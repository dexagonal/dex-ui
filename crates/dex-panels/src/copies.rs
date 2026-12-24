use crate::*;
use std::ops::Index;

/// Resolve the live source policy without allocating an expanded catalog on every projection.
pub(crate) struct Rules<'a> {
    pub layout: &'a Layout,
    pub base: &'a Catalog,
}
impl Index<&str> for Rules<'_> {
    type Output = Policy;
    fn index(&self, id: &str) -> &Policy {
        &self.base[self.layout.source(id)]
    }
}

impl CopyKind {
    fn check(self, p: &Policy) -> Result<()> {
        match self {
            Self::Split if !p.split => Err(Error::SplitDisabled),
            Self::Clone if !p.clone_tab => Err(Error::CloneDisabled),
            _ => Ok(()),
        }
    }
}

impl Layout {
    /// The registered panel that supplies content and policy for this view.
    pub fn source<'a>(&'a self, id: &'a str) -> &'a str {
        self.copies.get(id).map_or(id, |copy| &copy.source)
    }

    /// Check new copies against host permissions, including snapshots from outside the store.
    pub fn validate_import(&self, catalog: &Catalog) -> Result<()> {
        self.validate(catalog)?;
        self.check_added_copies(catalog, None)
    }

    pub(crate) fn check_added_copies(
        &self,
        catalog: &Catalog,
        current: Option<&Self>,
    ) -> Result<()> {
        for (id, copy) in &self.copies {
            if let Some(old) = current.and_then(|s| s.copies.get(id)) {
                if old.source != copy.source {
                    return Err(Error::Invalid);
                }
                if old.kind == copy.kind {
                    continue;
                }
            }
            copy.kind.check(&catalog[&copy.source])?;
        }
        Ok(())
    }

    pub(crate) fn add_copy(
        &mut self,
        id: &str,
        axis: Option<Axis>,
        rules: &Rules<'_>,
    ) -> Result<()> {
        let w = self
            .windows
            .iter_mut()
            .find(|w| w.contains(id))
            .ok_or(Error::UnknownPanel)?;
        let (kind, zone) = match axis {
            None => (CopyKind::Clone, Zone::After),
            Some(Axis::X) => (CopyKind::Split, Zone::Right),
            Some(Axis::Y) => (CopyKind::Split, Zone::Bottom),
        };
        kind.check(&rules[id])?;
        let source = rules.layout.source(id);
        // IDs are ASCII. Reserve room for a dot and a three-digit suffix.
        let prefix = &source[..source.len().min(92)];
        let next = (2..=513)
            .map(|i| format!("{prefix}.{i}"))
            .find(|key| !self.copies.contains_key(key) && !rules.base.contains_key(key))
            .ok_or(Error::Invalid)?;
        w.dock(&next, Some(id), zone)?;
        self.copies.insert(
            next.clone(),
            PanelCopy {
                source: source.into(),
                kind,
            },
        );
        self.focus = next;
        Ok(())
    }

    pub(crate) fn close_copy(&mut self, id: &str) -> Result<()> {
        let copy = self.copies.remove(id).ok_or(Error::Target)?;
        let w = self
            .windows
            .iter_mut()
            .find(|w| w.contains(id))
            .ok_or(Error::UnknownPanel)?;
        let docked = w.root.as_ref().is_some_and(|n| n.active(id));
        let next = if self.focus == id {
            let neighbor = w.root.as_ref().and_then(|n| n.after_close(id));
            let floating = w
                .floats
                .iter()
                .rev()
                .find(|f| f.id != id)
                .map(|f| f.id.as_str());
            let next = if docked {
                neighbor.or(floating)
            } else {
                floating.or(neighbor)
            };
            Some(next.unwrap_or(&copy.source).to_owned())
        } else {
            None
        };
        w.detach(id);
        if let Some(next) = next {
            self.set_focus(&next)?
        }
        Ok(())
    }
}

impl Node {
    // A clone opens after its origin, so prefer the tab to its left.
    // If the stack disappears, try its sibling before leaving that split.
    fn after_close(&self, id: &str) -> Option<&str> {
        match self {
            Self::Stack { tabs, active } if active == id => {
                let i = tabs.iter().position(|tab| tab == id)?;
                tabs.get(if i == 0 { 1 } else { i - 1 }).map(String::as_str)
            }
            Self::Stack { active, .. } => Some(active),
            Self::Split { first, second, .. } if second.active(id) => {
                second.after_close(id).or_else(|| first.after_close(id))
            }
            Self::Split { first, second, .. } => {
                first.after_close(id).or_else(|| second.after_close(id))
            }
        }
    }
}
