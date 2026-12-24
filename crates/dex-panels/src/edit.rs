use crate::*;

impl Node {
    pub(crate) fn remove(self, id: &str) -> Option<Node> {
        match self {
            Self::Stack {
                mut tabs,
                mut active,
            } => {
                if let Some(i) = tabs.iter().position(|t| t == id) {
                    tabs.remove(i);
                    if tabs.is_empty() {
                        return None;
                    }
                    if active == id {
                        active = tabs[i.min(tabs.len() - 1)].clone();
                    }
                }
                Some(Self::Stack { tabs, active })
            }
            Self::Split {
                first,
                second,
                ratio,
                axis,
                link,
                collapsed,
            } => match (first.remove(id), second.remove(id)) {
                (Some(a), Some(b)) => Some(Self::Split {
                    first: Box::new(a),
                    second: Box::new(b),
                    ratio,
                    axis,
                    link,
                    collapsed,
                }),
                (a, b) => a.or(b),
            },
        }
    }

    pub(crate) fn activate(&mut self, id: &str) -> bool {
        match self {
            Self::Stack { tabs, active } if tabs.iter().any(|t| t == id) => {
                *active = id.to_string();
                true
            }
            Self::Stack { .. } => false,
            Self::Split { first, second, .. } => first.activate(id) || second.activate(id),
        }
    }

    pub(crate) fn set_collapsed(
        &mut self,
        id: &str,
        collapse: bool,
        select: bool,
        c: &Rules<'_>,
    ) -> Result<String> {
        let Self::Split {
            first,
            second,
            collapsed,
            ..
        } = self
        else {
            return Err(Error::Target);
        };
        let side = if first.contains(id) {
            Side::First
        } else {
            Side::Second
        };
        let child = if side == Side::First {
            &mut **first
        } else {
            &mut **second
        };
        let Self::Stack { active, .. } = child else {
            return child.set_collapsed(id, collapse, select, c);
        };
        if collapse {
            if collapsed.is_some() {
                return Err(Error::Target);
            }
            let focus = active.clone();
            if !first.resizable(c) || !second.resizable(c) {
                return Err(Error::ResizeDisabled);
            }
            *collapsed = Some(side);
            Ok(focus)
        } else {
            if *collapsed != Some(side) {
                return Err(Error::Target);
            }
            *collapsed = None;
            if select {
                *active = id.to_owned();
            }
            Ok(active.clone())
        }
    }

    fn insert(&mut self, id: &str, target: Option<&str>, zone: Zone) -> Result<()> {
        if let Self::Split {
            first,
            second,
            collapsed,
            ..
        } = self
            && (target.is_some() || zone == Zone::Stack)
        {
            let side = if target.is_none_or(|t| first.contains(t)) {
                Side::First
            } else {
                Side::Second
            };
            if *collapsed == Some(side) {
                *collapsed = None;
            }
            return if side == Side::First { first } else { second }.insert(id, target, zone);
        }
        let edge = match zone {
            Zone::Top | Zone::Bottom => Axis::Y,
            Zone::Left | Zone::Right => Axis::X,
            _ => {
                let Self::Stack { tabs, active } = self else {
                    return Err(Error::Target);
                };
                let index = if zone == Zone::Stack {
                    tabs.len()
                } else {
                    tabs.iter()
                        .position(|t| Some(t.as_str()) == target)
                        .ok_or(Error::Target)?
                        + usize::from(zone == Zone::After)
                };
                tabs.insert(index, id.to_string());
                *active = id.to_owned();
                return Ok(());
            }
        };
        let fresh = Self::stack(id);
        let old = std::mem::replace(self, Self::stack(id));
        *self = if matches!(zone, Zone::Left | Zone::Top) {
            Self::split(edge, 0.5, fresh, old)
        } else {
            Self::split(edge, 0.5, old, fresh)
        };
        Ok(())
    }

    pub(crate) fn resizable(&self, policies: &Rules<'_>) -> bool {
        match self {
            Self::Stack { tabs, .. } => tabs.iter().all(|t| policies[t].resize),
            Self::Split { first, second, .. } => {
                first.resizable(policies) && second.resizable(policies)
            }
        }
    }

    pub(crate) fn adjust(
        &mut self,
        path: Option<&str>,
        group: Option<&str>,
        value: f64,
        policies: &Rules<'_>,
    ) -> Result<()> {
        let Self::Split { link, .. } = self else {
            return Ok(());
        };
        let selected = path == Some("") || group.is_some() && group == link.as_deref();
        if selected && !self.resizable(policies) {
            return Err(Error::ResizeDisabled);
        }
        if let Self::Split {
            ratio,
            first,
            second,
            ..
        } = self
        {
            if selected {
                *ratio = value;
            }
            first.adjust(
                path.and_then(|p| p.strip_prefix('0')),
                group,
                value,
                policies,
            )?;
            second.adjust(
                path.and_then(|p| p.strip_prefix('1')),
                group,
                value,
                policies,
            )?;
        }
        Ok(())
    }

    // A window can disappear even when either tree is at the depth limit.
    // Collapse only overflowing branches and retain the selected panel.
    fn trim_depth(&mut self, depth: usize, focus: &str) {
        let Self::Split { first, second, .. } = self else {
            return;
        };
        if depth < 32 {
            first.trim_depth(depth + 1, focus);
            second.trim_depth(depth + 1, focus);
            return;
        }
        let mut ids = vec![];
        self.collect(&mut ids);
        let active = if ids.contains(&focus) { focus } else { ids[0] }.to_owned();
        *self = Self::Stack {
            tabs: ids.into_iter().map(str::to_owned).collect(),
            active,
        };
    }

    fn unlink(&mut self) {
        if let Self::Split {
            first,
            second,
            link,
            ..
        } = self
        {
            *link = None;
            first.unlink();
            second.unlink();
        }
    }
}

impl Surface {
    pub(crate) fn detach(&mut self, id: &str) {
        self.root = self.root.take().and_then(|n| n.remove(id));
        self.floats.retain(|f| f.id != id);
    }

    pub(crate) fn dock(&mut self, id: &str, target: Option<&str>, zone: Zone) -> Result<()> {
        if let Some(t) = target
            && !self.root.as_ref().is_some_and(|n| n.contains(t))
        {
            return Err(Error::Target);
        }
        if target.is_none() && matches!(zone, Zone::Before | Zone::After) {
            return Err(Error::Target);
        }
        if let Some(n) = &mut self.root {
            n.insert(id, target, zone)
        } else {
            self.root = Some(Node::stack(id));
            Ok(())
        }
    }

    pub(crate) fn absorb(&mut self, mut other: Surface, focus: &str) {
        if let Some(mut tree) = other.root.take() {
            // Linked tracks are local to the lost window. Do not bind them to an unrelated grid.
            tree.unlink();
            self.root = Some(match self.root.take() {
                Some(main) => Node::split(Axis::X, 0.5, main, tree),
                None => tree,
            });
        }
        if let Some(tree) = self.root.as_mut() {
            tree.trim_depth(0, focus);
        }
        self.floats.extend(other.floats);
    }
}
