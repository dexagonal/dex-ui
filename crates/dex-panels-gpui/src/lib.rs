//! Native, application-owned GPUI panels. Commands and documents come from dex-panels.
mod appearance;
mod background;
mod material;
#[cfg(feature = "shaders")]
mod shader;
mod shape;
pub use appearance::*;
#[cfg(feature = "shaders")]
pub use shader::Shader;
pub use shape::Shape;
mod chrome;
mod geometry;
mod header;
mod input;
mod menus;
mod options;
mod placement;
mod pointer;
mod preview;
mod rail;
mod view;
mod windows;

use dex_panels::{Catalog, Command, Edit, Error, Layout, MAIN, PanelStore, Projection, Result};
pub use geometry::{Metrics, Position};
use gpui::{AnyWindowHandle, Context, Subscription};
use input::Menu;
pub use options::*;
use placement::Placement;
use pointer::Gesture;
use std::collections::BTreeMap;
pub use view::PanelWindow;
use windows::{Host, Opener};

/// One shared controller per workspace, referenced by all its native windows.
pub struct Panels {
    store: PanelStore,
    options: Options,
    opener: Opener,
    hosts: BTreeMap<String, Host>,
    next: u64,
    order: u64,
    busy: bool,
    pending: Option<Layout>,
    gesture: Option<Gesture>,
    preview: Option<preview::Preview>,
    hover: Option<(String, gpui::Task<()>)>,
    menu: Option<(String, Menu)>,
    menu_index: usize,
    message: Option<String>,
    _closed: Subscription,
}

impl Panels {
    pub fn layout(&self) -> &Layout {
        self.store.layout()
    }
    pub fn catalog(&self) -> &Catalog {
        self.store.catalog()
    }
    fn policy(&self, id: &str) -> &dex_panels::Policy {
        &self.catalog()[self.displayed_layout().source(id)]
    }
    pub fn tear_off_disabled(&self) -> &std::collections::BTreeSet<String> {
        &self.options.tear_off_disabled
    }
    pub fn can_tear_off(&self, id: &str) -> bool {
        self.options.allow_windows
            && self.options.allow_tear_off
            && !self.tear_off_disabled().contains(self.layout().source(id))
            && self
                .store
                .policy(id)
                .is_some_and(|p| p.movable && p.drag && p.transfer)
    }
    pub fn set_tear_off(&mut self, id: &str, allowed: bool, cx: &mut Context<Self>) -> Result<()> {
        let id = self.store.layout().source(id);
        if !self.catalog().contains_key(id) {
            return Err(Error::UnknownPanel);
        }
        if self.busy {
            return Err(Error::Stale);
        }
        if allowed {
            self.options.tear_off_disabled.remove(id);
        } else {
            self.options.tear_off_disabled.insert(id.to_owned());
        }
        self.gesture = None;
        self.changed(cx);
        Ok(())
    }
    pub fn keys(&self) -> &Keymap {
        &self.options.keys
    }
    pub fn dark(&self) -> bool {
        self.options.use_dark
    }
    pub fn busy(&self) -> bool {
        self.busy
    }
    pub fn window(&self, id: &str) -> Option<AnyWindowHandle> {
        self.hosts.get(id).map(|w| w.handle)
    }
    pub fn metrics(&self, id: &str) -> Option<Metrics> {
        self.hosts.get(id).map(|w| w.metrics.get())
    }
    pub fn theme(&self) -> Theme {
        if self.dark() {
            self.options.dark
        } else {
            self.options.light
        }
    }
    pub fn set_dark(&mut self, dark: bool, cx: &mut Context<Self>) {
        self.options.use_dark = dark;
        self.changed(cx)
    }
    pub fn set_keys(&mut self, keys: Keymap, cx: &mut Context<Self>) -> Result<()> {
        if !valid_shortcuts(&keys) {
            return Err(Error::Invalid);
        }
        self.options.keys = keys;
        self.changed(cx);
        Ok(())
    }
    pub fn configure(&mut self, catalog: Catalog, cx: &mut Context<Self>) -> Result<()> {
        self.store.configure(catalog)?;
        self.clear_preview();
        self.gesture = None;
        self.changed(cx);
        Ok(())
    }
    fn t(&self, label: &str) -> String {
        (self.options.translate)(label)
    }
    fn title(&self, id: &str) -> String {
        let source = self.displayed_layout().source(id);
        let title = self
            .options
            .titles
            .get(source)
            .map_or(source, String::as_str);
        if id == source {
            title.to_owned()
        } else {
            format!("{title} · {}", id.rsplit('.').next().unwrap_or(id))
        }
    }
    fn changed(&self, cx: &mut Context<Self>) {
        (self.options.on_change)(self);
        cx.notify();
    }
    fn notify(&mut self, label: &str, cx: &mut Context<Self>) {
        let s = self.t(label);
        self.message = Some(s.clone());
        cx.notify();
        cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(std::time::Duration::from_secs(3))
                .await;
            this.update(cx, |board, cx| {
                if board.message.as_ref() == Some(&s) {
                    board.message = None;
                    cx.notify()
                }
            })
            .ok();
        })
        .detach();
    }
    fn refusal(&mut self, err: Error, cx: &mut Context<Self>) {
        let text = match err {
            Error::Locked => "This panel is fixed in place.",
            Error::DragDisabled => "Dragging is disabled.",
            Error::TransferDisabled => "This panel stays in this window.",
            Error::ResizeDisabled => "Resizing is disabled.",
            Error::FloatDisabled => "This panel cannot float.",
            Error::SplitDisabled => "Splitting is disabled for this panel.",
            Error::CloneDisabled => "Cloning is disabled for this panel.",
            Error::Stale => "The layout changed. Start the move again.",
            _ => "This placement is unavailable.",
        };
        self.notify(text, cx)
    }
    fn viewport(&self, id: &str) -> Result<dex_panels::Viewport> {
        let host = self.hosts.get(id).ok_or(Error::UnknownWindow)?;
        Ok(host.metrics.get().viewport(self.theme().gap, host.zoom))
    }
    fn project(&self, layout: &Layout, id: &str) -> Result<Projection> {
        layout.project(id, self.viewport(id)?, self.catalog())
    }
    // Restoring a window can draw copies before their host is ready to commit the edit.
    // Resolve their metadata from the same layout that supplied the projected groups.
    fn displayed_layout(&self) -> &Layout {
        self.gesture
            .as_ref()
            .and_then(|g| g.preview.as_ref())
            .or(self.pending.as_ref())
            .unwrap_or_else(|| self.layout())
    }
    pub fn projection(&self, id: &str) -> Result<Projection> {
        self.project(self.displayed_layout(), id)
    }
    fn active(&self, window: &str) -> String {
        if self
            .layout()
            .surface(window)
            .is_ok_and(|w| w.contains(&self.layout().focus))
        {
            return self.layout().focus.clone();
        }
        self.projection(window)
            .ok()
            .and_then(|p| p.groups.first().map(|g| g.active.clone()))
            .unwrap_or_default()
    }

    /// Synchronously validate an edit. If it creates windows, wait for their hosts before committing.
    pub fn dispatch(&mut self, edit: impl Into<Edit>, cx: &mut Context<Self>) -> Result<()> {
        self.dispatch_at(edit.into(), None, cx)
    }
    fn extract(&mut self, id: String, placement: Option<Placement>, cx: &mut Context<Self>) {
        if placement.is_some() && !self.can_tear_off(&id) {
            return;
        }
        self.next += 1;
        let cmd = Command::Extract {
            id,
            window: format!("window-{}", self.next),
        };
        if let Err(e) = self.dispatch_at(cmd.into(), placement, cx) {
            self.refusal(e, cx)
        }
    }
    fn dispatch_at(
        &mut self,
        edit: Edit,
        placement: Option<Placement>,
        cx: &mut Context<Self>,
    ) -> Result<()> {
        if self.busy {
            return Err(Error::Stale);
        }
        let rev = self.store.revision();
        let next = self.store.preview(&edit, rev)?;
        let missing: Vec<_> = next
            .windows
            .iter()
            .filter(|w| !self.hosts.contains_key(&w.id))
            .map(|w| w.id.clone())
            .collect();
        if !missing.is_empty() && !self.options.allow_windows {
            return Err(Error::TransferDisabled);
        }
        self.menu = None;
        self.message = None;
        self.gesture = None;
        self.clear_preview();
        if missing.is_empty() {
            self.commit(&edit, rev, cx)
        } else {
            self.pending = Some(next);
            self.open_hosts(missing, Some((edit, rev)), placement, cx);
            Ok(())
        }
    }

    fn perform(&mut self, edit: impl Into<Edit>, cx: &mut Context<Self>) {
        if let Err(e) = self.dispatch(edit, cx) {
            self.refusal(e, cx)
        }
    }

    fn commit(&mut self, edit: &Edit, rev: u64, cx: &mut Context<Self>) -> Result<()> {
        self.store.dispatch(edit, rev)?;
        if let Edit::Run(Command::Split { id, .. }) = edit
            && let Some(host) = self.hosts.get_mut(&self.store.layout().owner(id)?.id)
        {
            host.zoom = false;
        }
        if matches!(edit, Edit::Run(Command::Restore { .. })) {
            for window in self.hosts.values_mut() {
                window.zoom = false;
            }
        }
        self.retire(cx);
        if !matches!(
            edit,
            Edit::Run(Command::Focus { .. } | Command::Resize { .. } | Command::Frame { .. })
        ) {
            self.activate_owner(cx)
        }
        self.changed(cx);
        Ok(())
    }

    fn recover_all(store: &mut PanelStore) -> Result<()> {
        while let Some(w) = store.layout().windows.iter().find(|w| w.id != MAIN) {
            store.dispatch(
                &Command::Recover {
                    window: w.id.clone(),
                }
                .into(),
                store.revision(),
            )?;
        }
        Ok(())
    }
}
