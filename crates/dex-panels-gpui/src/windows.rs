use super::*;
use gpui::{
    App, AppContext, Bounds, Entity, FocusHandle, Render, Task, Window, WindowBounds, WindowId,
    WindowOptions, px, size,
};
use std::cell::Cell;
use std::rc::Rc;

type Build = Box<dyn FnOnce(&mut Window, &mut App) -> Entity<PanelWindow>>;
pub(super) type Opener = Rc<dyn Fn(WindowOptions, Build, &mut App) -> Task<gpui::Result<()>>>;

pub(super) struct Host {
    pub handle: AnyWindowHandle,
    pub focus: FocusHandle,
    pub metrics: Rc<Cell<Metrics>>,
    pub stamp: u64,
    pub zoom: bool,
}

impl Panels {
    pub fn open(store: PanelStore, options: Options, cx: &mut App) -> Result<Entity<Self>> {
        Self::open_with(store, options, |view, _, _| view, cx)
    }

    /// The wrapper can install an application's root view, focus handling and theme per window.
    pub fn open_with<R: Render + 'static>(
        mut store: PanelStore,
        options: Options,
        wrap: impl Fn(Entity<PanelWindow>, &mut Window, &mut App) -> Entity<R> + 'static,
        cx: &mut App,
    ) -> Result<Entity<Self>> {
        if !valid_shortcuts(&options.keys) {
            return Err(Error::Invalid);
        }
        for theme in [options.light, options.dark] {
            if !(1.0..=96.).contains(&theme.gap) || !(0.0..=96.).contains(&theme.radius) {
                return Err(Error::Invalid);
            }
        }
        for (_, preset) in &options.presets {
            preset.validate(store.catalog())?
        }
        Self::recover_all(&mut store)?;
        menus::register_bindings(cx);
        let wrap = Rc::new(wrap);
        let opener: Opener = Rc::new(move |opts, build, cx| {
            let wrap = wrap.clone();
            let open = cx.open_window(opts, move |w, cx| wrap(build(w, cx), w, cx));
            cx.spawn(async move |_| open.await.map(|_| ()))
        });
        let entity = cx.new(|cx: &mut Context<Self>| {
            let weak = cx.weak_entity();
            let closed = cx.on_window_closed(move |cx, id| {
                weak.update(cx, |this, cx| this.closed(id, cx)).ok();
            });
            Self {
                store,
                options,
                opener,
                hosts: BTreeMap::new(),
                next: 1,
                order: 0,
                busy: false,
                pending: None,
                gesture: None,
                preview: None,
                hover: None,
                menu: None,
                menu_index: 0,
                message: None,
                _closed: closed,
            }
        });
        entity.update(cx, |board, cx| {
            board.open_hosts(vec![MAIN.to_owned()], None, None, cx)
        });
        Ok(entity)
    }

    pub(super) fn open_hosts(
        &mut self,
        ids: Vec<String>,
        edit: Option<(Edit, u64)>,
        placement: Option<Placement>,
        cx: &mut Context<Self>,
    ) {
        self.busy = true;
        let mut tasks = vec![];
        for id in ids {
            let board = cx.entity();
            let (w, h) = if id == MAIN {
                self.options.initial_size
            } else {
                (820., 620.)
            };
            let mut bounds = Bounds::centered(None, size(px(w), px(h)), cx);
            if id != MAIN {
                let offset = (self.hosts.len() % 5) as f32 * 26.;
                bounds.origin.x += px(offset);
                bounds.origin.y += px(offset);
            }
            let mut display_id = None;
            if let Some((display, positioned)) = placement.and_then(|p| p.resolve(cx)) {
                display_id = Some(display);
                bounds = positioned;
            }
            let options = WindowOptions {
                display_id,
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                window_min_size: Some(size(px(326.), px(280.))),
                ..Default::default()
            };
            let build: Build =
                Box::new(move |window, cx| PanelWindow::attach(board, id, window, cx));
            tasks.push((self.opener)(options, build, cx));
        }
        cx.spawn(async move |this, cx| {
            let mut ok = true;
            for task in tasks {
                if let Err(error) = task.await {
                    eprintln!("Dex Panels could not open a window. {error}");
                    ok = false;
                }
            }
            this.update(cx, |board, cx| {
                board.busy = false;
                let pending = board.pending.take();
                let ready = ok
                    && pending
                        .as_ref()
                        .is_none_or(|l| l.windows.iter().all(|w| board.hosts.contains_key(&w.id)));
                if !ready {
                    board.retire(cx);
                    board.notify("The window could not open. The layout is unchanged.", cx);
                } else if let Some((edit, rev)) = edit
                    && let Err(error) = board.commit(&edit, rev, cx)
                {
                    board.retire(cx);
                    board.refusal(error, cx);
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(super) fn activate_owner(&self, cx: &mut Context<Self>) {
        let Ok(owner) = self.layout().owner(&self.layout().focus) else {
            return;
        };
        if let Some(host) = self.hosts.get(&owner.id) {
            let handle = host.handle;
            let focus = host.focus.clone();
            cx.defer(move |cx| {
                handle
                    .update(cx, |_, window, cx| {
                        window.activate_window();
                        window.focus(&focus, cx);
                    })
                    .ok();
            });
        }
    }
    pub(super) fn retire(&mut self, cx: &mut Context<Self>) {
        let stale: Vec<_> = self
            .hosts
            .keys()
            .filter(|id| self.layout().surface(id).is_err())
            .cloned()
            .collect();
        for id in stale {
            self.remove(&id, cx)
        }
    }
    fn remove(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(host) = self.hosts.remove(id) {
            cx.defer(move |cx| {
                host.handle
                    .update(cx, |_, window, _| window.remove_window())
                    .ok();
            })
        }
    }
    fn closed(&mut self, id: WindowId, cx: &mut Context<Self>) {
        let Some(key) = self
            .hosts
            .iter()
            .find(|(_, w)| w.handle.window_id() == id)
            .map(|(k, _)| k.clone())
        else {
            return;
        };
        self.hosts.remove(&key);
        self.menu = None;
        self.gesture = None;
        if key == MAIN {
            for id in self.hosts.keys().cloned().collect::<Vec<_>>() {
                self.remove(&id, cx)
            }
        } else if self.layout().surface(&key).is_ok() {
            let action = Command::Recover { window: key };
            if let Err(e) = self.commit(&action.into(), self.store.revision(), cx) {
                self.refusal(e, cx)
            }
        }
        cx.notify();
    }
    pub(super) fn mark_active(&mut self, id: &str) {
        self.order += 1;
        if let Some(w) = self.hosts.get_mut(id) {
            w.stamp = self.order
        }
    }
}
