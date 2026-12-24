use crate::*;

impl Policy {
    fn check(&self, drag: bool, transfer: bool) -> Result<()> {
        if !self.movable {
            return Err(Error::Locked);
        }
        if drag && !self.drag {
            return Err(Error::DragDisabled);
        }
        if transfer && !self.transfer {
            return Err(Error::TransferDisabled);
        }
        Ok(())
    }
}

impl Layout {
    /// Apply to a detached copy. A refusal leaves the input document unchanged.
    pub fn apply(&self, cmd: &Command, policies: &Catalog) -> Result<Self> {
        self.validate(policies)?;
        let mut next = self.clone();
        next.execute(
            cmd,
            &Rules {
                layout: self,
                base: policies,
            },
        )?;
        next.windows
            .retain(|w| w.id == MAIN || w.root.is_some() || !w.floats.is_empty());
        next.validate(policies)?;
        Ok(next)
    }

    fn surface_mut(&mut self, id: &str) -> Result<&mut Surface> {
        self.windows
            .iter_mut()
            .find(|w| w.id == id)
            .ok_or(Error::UnknownWindow)
    }

    fn take(&mut self, id: &str, window: &str, drag: bool, c: &Rules<'_>) -> Result<()> {
        let w = self
            .windows
            .iter_mut()
            .find(|w| w.contains(id))
            .ok_or(Error::UnknownPanel)?;
        c[id].check(drag, w.id != window)?;
        w.detach(id);
        self.focus = id.to_string();
        Ok(())
    }

    pub(crate) fn set_focus(&mut self, id: &str) -> Result<()> {
        let w = self
            .windows
            .iter_mut()
            .find(|w| w.contains(id))
            .ok_or(Error::UnknownPanel)?;
        if let Some(i) = w.floats.iter().position(|f| f.id == id) {
            let f = w.floats.remove(i);
            w.floats.push(f);
        } else if let Some(n) = &mut w.root {
            n.activate(id);
        }
        self.focus = id.to_string();
        Ok(())
    }

    fn set_frame(&mut self, id: &str, rect: Rect, drag: bool, c: &Rules<'_>) -> Result<()> {
        let f = self
            .windows
            .iter_mut()
            .flat_map(|w| w.floats.iter_mut())
            .find(|f| f.id == id)
            .ok_or(Error::Target)?;
        if f.frame.x != rect.x || f.frame.y != rect.y {
            c[id].check(drag, false)?;
        }
        if (f.frame.w != rect.w || f.frame.h != rect.h) && !c[id].resize {
            return Err(Error::ResizeDisabled);
        }
        f.frame = rect;
        self.set_focus(id)
    }

    fn gather(&mut self, c: &Rules<'_>) -> Result<()> {
        while self.windows.len() > 1 {
            let other = self.windows.remove(1);
            for id in other.panels() {
                c[id].check(false, true)?;
            }
            self.windows[0].absorb(other, &self.focus);
        }
        Ok(())
    }

    fn restore(&mut self, layout: &Layout, c: &Catalog) -> Result<()> {
        layout.validate(c)?;
        layout.check_added_copies(c, Some(self))?;
        for id in layout.windows.iter().flat_map(Surface::panels) {
            let source = layout.source(id);
            let p = &c[source];
            let original = if layout.copies.contains_key(id) && !self.copies.contains_key(id) {
                source
            } else {
                id
            };
            let old = self.owner(original)?;
            let new = layout.owner(id)?;
            if old.id != new.id {
                p.check(false, true)?;
            }
            if !p.movable && old != new {
                return Err(Error::Locked);
            }
            if !p.resize && old != new {
                return Err(Error::ResizeDisabled);
            }
            if !p.float
                && new.floats.iter().any(|f| f.id == id)
                && !old.floats.iter().any(|f| f.id == id)
            {
                return Err(Error::FloatDisabled);
            }
        }
        *self = layout.clone();
        Ok(())
    }

    fn execute(&mut self, cmd: &Command, c: &Rules<'_>) -> Result<()> {
        match cmd {
            Command::Collapse { id } | Command::Expand { id, .. } => {
                let root = self
                    .windows
                    .iter_mut()
                    .find(|w| w.contains(id))
                    .ok_or(Error::UnknownPanel)?
                    .root
                    .as_mut()
                    .filter(|root| root.contains(id))
                    .ok_or(Error::Target)?;
                self.focus = root.set_collapsed(
                    id,
                    matches!(cmd, Command::Collapse { .. }),
                    matches!(cmd, Command::Expand { select: true, .. }),
                    c,
                )?;
            }
            Command::Clone { id } => self.add_copy(id, None, c)?,
            Command::Split { id, axis } => self.add_copy(id, Some(*axis), c)?,
            Command::CloseCopy { id } => self.close_copy(id)?,
            Command::Focus { id } => self.set_focus(id)?,
            Command::Place {
                id,
                window,
                target,
                zone,
                drag,
            } => {
                self.take(id, window, *drag, c)?;
                self.surface_mut(window)?
                    .dock(id, target.as_deref(), *zone)?;
            }
            Command::Float { id, frame, drag } => {
                let owner = self.owner(id)?;
                if owner.floats.iter().any(|f| f.id == *id) {
                    return Err(Error::Target);
                }
                let window = owner.id.clone();
                self.take(id, &window, *drag, c)?;
                if !c[id].float {
                    return Err(Error::FloatDisabled);
                }
                self.surface_mut(&window)?.floats.push(Floating {
                    id: id.clone(),
                    frame: *frame,
                });
            }
            Command::Frame { id, frame, drag } => self.set_frame(id, *frame, *drag, c)?,
            Command::Extract { id, window } => {
                if self.surface(window).is_ok() {
                    return Err(Error::Duplicate);
                }
                self.take(id, window, false, c)?;
                self.windows.push(Surface {
                    id: window.clone(),
                    root: Some(Node::stack(id)),
                    floats: vec![],
                });
            }
            Command::Resize {
                window,
                path,
                ratio,
            } => {
                let tree = self
                    .surface_mut(window)?
                    .root
                    .as_mut()
                    .ok_or(Error::Target)?;
                let Some(Node::Split {
                    link, collapsed, ..
                }) = tree.at(path)
                else {
                    return Err(Error::Target);
                };
                if collapsed.is_some() {
                    return Err(Error::ResizeDisabled);
                }
                tree.adjust(Some(path), link.clone().as_deref(), *ratio, c)?;
            }
            Command::Recover { window } => {
                let i = self
                    .windows
                    .iter()
                    .position(|w| w.id == *window)
                    .ok_or(Error::UnknownWindow)?;
                if i == 0 {
                    return Err(Error::Target);
                }
                let other = self.windows.remove(i);
                self.windows[0].absorb(other, &self.focus);
            }
            Command::Gather => self.gather(c)?,
            Command::Restore { layout } => self.restore(layout, c.base)?,
        }
        Ok(())
    }
}
