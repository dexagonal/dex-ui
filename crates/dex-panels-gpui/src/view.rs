use super::*;
use dex_panels::{Projection, Rect};
use geometry::body;
use gpui::{
    AnyElement, App, AppContext, Div, Entity, FocusHandle, MouseButton, MouseMoveEvent,
    MouseUpEvent, Render, Role, StyleRefinement, WeakEntity, Window, canvas, div, prelude::*, px,
    rgb,
};
use input::Request;
use pointer::Handle;
use std::cell::Cell;
use std::rc::Rc;

/// A native view for one host. The registered application root may wrap this entity.
pub struct PanelWindow {
    pub(super) id: String,
    pub(super) backdrop: background::Backdrop,
    foreground: Option<Entity<Foreground>>,
    pub(super) panels: Entity<Panels>,
    pub(super) focus: FocusHandle,
    pub(super) menu_focus: Vec<FocusHandle>,
    pub(super) menu_back: Option<FocusHandle>,
    pub(super) menu_scroll: gpui::ScrollHandle,
    pub(super) metrics: Rc<Cell<Metrics>>,
}

pub(super) fn box_at(r: Rect) -> Div {
    div()
        .absolute()
        .left(px(r.x as f32))
        .top(px(r.y as f32))
        .w(px(r.w as f32))
        .h(px(r.h as f32))
}

impl PanelWindow {
    pub(super) fn attach(
        board: Entity<Panels>,
        id: String,
        w: &mut Window,
        cx: &mut App,
    ) -> Entity<Self> {
        let focus = cx.focus_handle();
        w.focus(&focus, cx);
        let metrics = Rc::new(Cell::new(Metrics::from_window(w, cx)));
        let name = board.update(cx, |b, _| {
            b.hosts.insert(
                id.clone(),
                Host {
                    handle: w.window_handle(),
                    focus: focus.clone(),
                    metrics: metrics.clone(),
                    stamp: 0,
                    zoom: false,
                },
            );
            b.mark_active(&id);
            if id == MAIN {
                b.options.title.clone()
            } else {
                format!("{} · {}", b.options.title, b.host_name(&id))
            }
        });
        w.set_window_title(&name);
        cx.new(|cx: &mut Context<Self>| {
            cx.observe(&board, |_, _, cx| cx.notify()).detach();
            cx.observe_window_bounds(w, |this, window, cx| {
                this.metrics.set(Metrics::from_window(window, cx));
                this.panels.update(cx, |b, cx| {
                    if b.gesture.take().is_some() {
                        cx.notify()
                    }
                });
                cx.notify();
            })
            .detach();
            cx.observe_window_visibility(w, |_, _, _, cx| cx.notify())
                .detach();
            cx.observe_window_activation(w, |this, window, cx| {
                if window.is_window_active() {
                    this.panels.update(cx, |b, _| b.mark_active(&this.id))
                }
            })
            .detach();
            Self {
                backdrop: Default::default(),
                foreground: None,
                panels: board,
                id,
                focus,
                menu_focus: Vec::new(),
                menu_back: None,
                menu_scroll: gpui::ScrollHandle::new(),
                metrics,
            }
        })
    }

    pub(super) fn click(
        &self,
        request: Request,
    ) -> impl Fn(&gpui::ClickEvent, &mut Window, &mut App) + use<> {
        let board = self.panels.clone();
        let id = self.id.clone();
        let focus = self.focus.clone();
        move |_, w, cx| {
            w.focus(&focus, cx);
            board.update(cx, |b, cx| b.request(&id, request.clone(), cx));
        }
    }

    pub(super) fn start(
        &self,
        handle: Handle,
    ) -> impl Fn(&gpui::MouseDownEvent, &mut Window, &mut App) + use<> {
        let board = self.panels.clone();
        let id = self.id.clone();
        let focus = self.focus.clone();
        let metrics = self.metrics.clone();
        move |event, w, cx| {
            cx.stop_propagation();
            w.focus(&focus, cx);
            let screen = metrics.get().origin + Position::from(event.position);
            board.update(cx, |b, cx| {
                if let Handle::Tab(panel) = &handle
                    && b.store.policy(panel).is_some_and(|p| !p.drag || !p.movable)
                {
                    b.perform(Command::Focus { id: panel.clone() }, cx);
                    return;
                }
                if let Handle::Split(split, _) = &handle {
                    if event.click_count == 2 {
                        if (!event.modifiers.shift || !split.enabled)
                            && let Some(panel) = &split.toggle
                            && let Some(command) = b.group_action(panel)
                        {
                            b.perform(command, cx);
                            return;
                        }
                        if split.enabled {
                            b.perform(
                                Command::Resize {
                                    window: id.clone(),
                                    path: split.path.clone(),
                                    ratio: 0.5,
                                },
                                cx,
                            );
                        }
                        return;
                    }
                    if !split.enabled {
                        return;
                    }
                }
                b.begin(&id, handle.clone(), screen, cx)
            });
        }
    }
    fn capture(&self) -> AnyElement {
        let board = self.panels.clone();
        let metrics = self.metrics.clone();
        canvas(
            |_, _, _| (),
            move |_, _, w, _| {
                let model = board.clone();
                let origin = metrics.clone();
                w.on_mouse_event(move |e: &MouseMoveEvent, phase, _, cx| {
                    if !phase.capture() || model.read(cx).gesture.is_none() {
                        return;
                    }
                    let pos = origin.get().origin + Position::from(e.position);
                    model.update(cx, |b, cx| {
                        if e.pressed_button == Some(MouseButton::Left) {
                            b.track(pos, cx)
                        } else {
                            b.gesture = None;
                            cx.notify()
                        }
                    });
                });
                w.on_mouse_event(move |e: &MouseUpEvent, phase, _, cx| {
                    if !phase.capture()
                        || e.button != MouseButton::Left
                        || board.read(cx).gesture.is_none()
                    {
                        return;
                    }
                    let pos = metrics.get().origin + Position::from(e.position);
                    board.update(cx, |b, cx| b.end(pos, cx));
                });
            },
        )
        .absolute()
        .size_full()
        .into_any_element()
    }

    fn shell(&self, theme: Theme) -> Div {
        let board = self.panels.clone();
        let id = self.id.clone();
        div()
            .relative()
            .size_full()
            .overflow_hidden()
            .bg(rgb(theme.canvas))
            .text_size(px(13.))
            .text_color(rgb(theme.ink))
            .track_focus(&self.focus)
            .capture_key_down(move |e, window, cx| {
                if board.update(cx, |b, cx| b.key(&id, e, cx)) {
                    cx.stop_propagation();
                    window.prevent_default()
                }
            })
    }

    fn content(
        &self,
        id: String,
        r: Rect,
        style: PanelStyle,
        window: &mut Window,
        cx: &mut App,
    ) -> AnyElement {
        let content = self.panel_content(&id, r, style, window, cx);
        let board = self.panels.clone();
        box_at(r)
            .id(format!("body-{id}"))
            .role(Role::TabPanel)
            .aria_label(self.panels.read(cx).title(&id))
            .overflow_hidden()
            .capture_any_mouse_down(move |_, _, cx| {
                if board.read(cx).layout().focus != id {
                    board.update(cx, |b, cx| b.perform(Command::Focus { id: id.clone() }, cx));
                }
            })
            .child(content)
            .into_any_element()
    }

    pub(super) fn panel_content(
        &self,
        id: &str,
        r: Rect,
        style: PanelStyle,
        window: &mut Window,
        cx: &mut App,
    ) -> AnyElement {
        let state = self.panels.read(cx);
        let factory = state.options.content.clone();
        let info = PanelFrame {
            source: state.displayed_layout().source(id).into(),
            id: id.to_owned(),
            window: self.id.clone(),
            body: r,
            style,
            theme: state.theme(),
            dark: state.dark(),
        };
        factory(info, window, cx)
    }
}

impl Render for PanelWindow {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let next = Metrics::from_window(window, cx);
        let old = self.metrics.replace(next);
        if (old.width, old.height) != (next.width, next.height)
            && self.panels.read(cx).preview(&self.id).is_some()
        {
            self.panels.update(cx, |b, _| b.clear_preview());
            self.foreground = None;
        }
        self.sync_menu_focus(window, cx);
        let board = self.panels.read(cx);
        let here = board.menu.as_ref().is_some_and(|(id, _)| id == &self.id);
        let mut root = self
            .shell(board.theme())
            .when(here, |root| root.key_context(menus::MENU_CONTEXT))
            .child(self.capture());
        let Ok(scene) = board.projection(&self.id) else {
            return root;
        };
        root = root.children(self.background(&scene, window, cx));
        if !self.backdrop.animating() {
            self.foreground = None;
            return self.render_panels(root, &scene, window, cx);
        }
        // A shader tick invalidates the background, not the application's entire view tree.
        let layer = if let Some(layer) = &self.foreground {
            layer.update(cx, |layer, _| layer.scene = scene);
            layer.clone()
        } else {
            let host = cx.weak_entity();
            let layer = cx.new(|cx: &mut Context<Foreground>| {
                cx.observe(&self.panels, |_, _, cx| cx.notify()).detach();
                Foreground { host, scene }
            });
            self.foreground = Some(layer.clone());
            layer
        };
        root.child(layer.cached(StyleRefinement::default().size_full()))
    }
}

struct Foreground {
    host: WeakEntity<PanelWindow>,
    scene: Projection,
}

impl Render for Foreground {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.host
            .update(cx, |host, cx| {
                host.render_panels(div().relative().size_full(), &self.scene, window, cx)
            })
            .unwrap_or_else(|_| div())
    }
}

impl PanelWindow {
    fn render_panels(
        &self,
        mut root: Div,
        scene: &Projection,
        window: &mut Window,
        cx: &mut App,
    ) -> Div {
        let board = self.panels.read(cx);
        let active = scene
            .groups
            .iter()
            .find(|g| g.active == board.displayed_layout().focus)
            .or_else(|| scene.groups.first())
            .map(|g| g.active.as_str())
            .unwrap_or_default();
        if board.appearance().clip_background_to_panels {
            root = root.child(background::cutouts(board, scene))
        }
        root = root.child(self.toolbar(board, active));
        if scene.groups.is_empty() {
            root = root.child(self.empty(board))
        }
        for d in &scene.dividers {
            root = root.child(self.separator(d, board, scene, active))
        }
        for group in &scene.groups {
            let board = self.panels.read(cx);
            let style = board.style(group, &group.active);
            root = root.child(self.group(group, board, scene.compact, &style));
            if group.collapsed.is_some() {
                continue;
            }
            let frame = body(group.rect, &style);
            root = root.child(self.content(group.active.clone(), frame, style, window, cx));
            if group.floating && self.panels.read(cx).policy(&group.active).resize {
                root = root.child(self.corner(group, frame, self.panels.read(cx)));
            }
        }
        root = root.children(self.overlay(scene, window, cx));
        let board = self.panels.read(cx);
        root.children(self.drag_feedback(board, scene))
            .children(self.menu(board, scene))
            .children(self.message(board))
    }
}
