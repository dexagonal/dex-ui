use super::*;
use dex_panels::{Axis, Divider, Group, Rect};
use geometry::{HEADER, PAD, TOP, screen_rect, tab_slots};
use gpui::{
    AnyElement, CursorStyle, Div, FontWeight, MouseButton, Role, Stateful, div, prelude::*, px, rgb,
};
use input::Request;
use pointer::Handle;
use view::box_at;

impl PanelWindow {
    pub(super) fn button(&self, b: &Panels, label: String, request: Request) -> Stateful<Div> {
        let t = b.theme();
        div()
            .id(label.clone())
            .role(Role::Button)
            .aria_label(label.clone())
            .focusable()
            .tab_stop(true)
            .h(px(30.))
            .px(px(9.))
            .flex()
            .items_center()
            .justify_center()
            .rounded(px(7.))
            .whitespace_nowrap()
            .text_size(px(13.))
            .font_weight(FontWeight::MEDIUM)
            .text_color(rgb(t.muted))
            .cursor_pointer()
            .hover(move |style| style.bg(rgb(t.selection)).text_color(rgb(t.accent)))
            .focus_visible(move |s| s.bg(rgb(t.selection)).text_color(rgb(t.accent)))
            .on_click(self.click(request))
            .child(label)
    }

    pub(super) fn toolbar(&self, b: &Panels) -> Div {
        let t = b.theme();
        let width = self.metrics.get().width;
        let mut tools = div().flex().gap(px(4.)).items_center();
        let id = b.active(&self.id);
        let action = |a: Action| Request::Action(a, id.clone());
        if width > 900. {
            for (name, layout) in b.options.presets.iter().take(3) {
                tools = tools.child(
                    self.button(
                        b,
                        name.clone(),
                        Request::Command(Command::Restore {
                            layout: layout.clone(),
                        }),
                    )
                    .bg(rgb(t.surface))
                    .text_color(rgb(t.ink)),
                );
            }
            tools = tools.child(div().w(px(1.)).h(px(18.)).mx(px(7.)).bg(rgb(t.line)))
        }
        if width > 720. {
            for (label, a, enabled) in [
                ("↶", Action::Undo, b.store.can_undo()),
                ("↷", Action::Redo, b.store.can_redo()),
            ] {
                let item = self
                    .button(b, label.into(), action(a))
                    .text_size(px(18.))
                    .aria_label(b.t(a.label()));
                tools = tools.child(if enabled { item } else { item.opacity(0.35) })
            }
            tools = tools.child(self.button(b, b.t("Shortcuts"), action(Action::Keys)));
        }
        if width > 450. {
            tools = tools.child(self.button(
                b,
                b.t(if b.dark() { "Light" } else { "Dark" }),
                Request::Theme,
            ));
        }
        tools = tools.child(
            self.button(b, b.t("Layout"), Request::Open(Menu::Layout))
                .bg(rgb(t.selection))
                .text_color(rgb(t.accent)),
        );
        let name = if self.id == MAIN {
            b.options.title.clone()
        } else {
            b.host_name(&self.id)
        };
        div()
            .absolute()
            .left(px(PAD as f32 + 3.))
            .right(px(PAD as f32))
            .top_0()
            .h(px(TOP as f32))
            .flex()
            .items_center()
            .justify_between()
            .gap(px(6.))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(10.))
                    .min_w_0()
                    .child(logo(t.accent))
                    .child(
                        div()
                            .text_size(px(16.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .truncate()
                            .child(name),
                    ),
            )
            .child(tools)
    }

    fn tab(&self, g: &Group, b: &Panels, id: String, width: f64) -> Stateful<Div> {
        let t = b.theme();
        let selected = id == g.active;
        let p = &b.catalog()[&id];
        let draggable = p.movable && p.drag;
        let moving = b
            .gesture
            .as_ref()
            .is_some_and(|g| matches!(&g.handle,Handle::Tab(panel) if panel==&id));
        let board = self.panels.clone();
        let win = self.id.clone();
        let target = id.clone();
        let title = b.title(&id);
        div()
            .id(format!("tab-{id}"))
            .role(Role::Tab)
            .aria_selected(selected)
            .aria_label(title.clone())
            .focusable()
            .tab_stop(selected)
            .flex()
            .items_center()
            .gap(px(6.))
            .h(px(HEADER as f32 - 2.))
            .w(px(width as f32))
            .px(px(7.))
            .text_size(px(13.))
            .font_weight(FontWeight::SEMIBOLD)
            .text_color(rgb(if selected { t.ink } else { t.muted }))
            .overflow_hidden()
            .cursor(if draggable {
                CursorStyle::OpenHand
            } else {
                CursorStyle::PointingHand
            })
            .hover(move |s| s.bg(rgb(t.selection)))
            .focus_visible(move |s| s.bg(rgb(t.selection)))
            .when(moving, |tab| tab.bg(rgb(t.selection)))
            .when(g.tabs.len() > 1 && selected, |tab| {
                tab.border_b_2().border_color(rgb(t.accent))
            })
            .on_mouse_down(MouseButton::Left, self.start(Handle::Tab(id.clone())))
            .on_mouse_down(MouseButton::Right, move |_, _, cx| {
                board.update(cx, |b, cx| {
                    b.request(&win, Request::Open(Menu::Panel(target.clone())), cx)
                });
            })
            .child(
                div()
                    .text_color(rgb(if selected { t.accent } else { t.muted }))
                    .child(if draggable { "⠿" } else { "·" }),
            )
            .child(div().truncate().child(title))
    }

    pub(super) fn group(&self, g: &Group, b: &Panels, compact: bool) -> Stateful<Div> {
        let t = b.theme();
        let id = &g.active;
        let p = &b.catalog()[id];
        let mut strip = div()
            .relative()
            .flex()
            .items_center()
            .h(px(HEADER as f32 - 1.))
            .border_b_1()
            .border_color(rgb(t.line))
            .px(px(5.));
        for (tab, r) in tab_slots(g) {
            strip = strip.child(self.tab(g, b, tab, r.w))
        }
        let mut extra = div().flex().items_center().flex_1().justify_end();
        if p.movable && p.drag {
            let handler = if g.floating {
                Handle::Frame {
                    id: id.clone(),
                    rect: g.rect,
                    size: false,
                }
            } else {
                Handle::Tab(id.clone())
            };
            extra = extra.child(
                div()
                    .flex_1()
                    .h(px(HEADER as f32 - 2.))
                    .flex()
                    .items_center()
                    .justify_center()
                    .text_color(rgb(t.muted))
                    .cursor(CursorStyle::OpenHand)
                    .when(g.floating, |area| area.child("⠿"))
                    .on_mouse_down(MouseButton::Left, self.start(handler)),
            );
        }
        if g.rect.w >= 255. && !compact && p.movable && p.transfer && b.options.allow_windows {
            extra = extra.child(
                self.button(b, "↗".into(), Request::Action(Action::Extract, id.clone()))
                    .aria_label(b.t(Action::Extract.label()))
                    .text_size(px(17.)),
            )
        }
        extra = extra.child(
            self.button(b, "•••".into(), Request::Open(Menu::Panel(id.clone())))
                .aria_label(b.t(Action::Menu.label()))
                .text_size(px(11.)),
        );
        box_at(screen_rect(g.rect))
            .id(format!("panel-{id}"))
            .occlude()
            .bg(rgb(t.surface))
            .border_1()
            .border_color(rgb(if g.floating || b.layout().focus == *id {
                t.accent
            } else {
                t.line
            }))
            .when(g.floating, |base| base.shadow_lg())
            .rounded(px(t.radius))
            .overflow_hidden()
            .child(strip.child(extra))
    }

    pub(super) fn separator(&self, d: &Divider, b: &Panels) -> Stateful<Div> {
        let t = b.theme();
        let x = d.axis == Axis::X;
        let active = matches!(&b.menu,Some((id,Menu::Resize(i))) if id==&self.id&&b.projection(id).is_ok_and(|p|p.dividers.iter().filter(|t|t.enabled).nth(*i)==Some(d)));
        let bar = box_at(screen_rect(d.rect))
            .id(format!("divider-{}", d.path))
            .role(Role::Splitter)
            .aria_label(b.t("Resize panels"))
            .aria_numeric_value(d.offset / d.span * 100.)
            .flex()
            .items_center()
            .justify_center();
        if !d.enabled {
            return bar;
        }
        bar.cursor(if x {
            CursorStyle::ResizeLeftRight
        } else {
            CursorStyle::ResizeUpDown
        })
        .hover(move |s| s.bg(rgb(t.selection)))
        .when(active, |s| s.bg(rgb(t.selection)))
        .on_mouse_down(
            MouseButton::Left,
            self.start(Handle::Split(d.clone(), Vec::new())),
        )
        .child(
            div()
                .rounded_full()
                .w(px(if x { 3. } else { 30. }))
                .h(px(if x { 30. } else { 3. }))
                .bg(
                    rgb(if active { t.accent } else { t.muted }).alpha(if active {
                        1.
                    } else {
                        0.35
                    }),
                ),
        )
    }
    pub(super) fn corner(&self, g: &Group, b: &Panels) -> Div {
        let r = screen_rect(g.rect);
        box_at(Rect {
            x: r.x + r.w - 23.,
            y: r.y + r.h - 23.,
            w: 23.,
            h: 23.,
        })
        .occlude()
        .cursor(CursorStyle::ResizeUpLeftDownRight)
        .text_color(rgb(b.theme().muted))
        .child("◢")
        .on_mouse_down(
            MouseButton::Left,
            self.start(Handle::Frame {
                id: g.active.clone(),
                rect: g.rect,
                size: true,
            }),
        )
    }
    pub(super) fn empty(&self, b: &Panels) -> Div {
        div()
            .absolute()
            .inset_0()
            .top(px(TOP as f32))
            .flex()
            .items_center()
            .justify_center()
            .child(
                self.button(
                    b,
                    b.t("Gather windows"),
                    Request::Action(Action::Gather, String::new()),
                )
                .bg(rgb(b.theme().surface)),
            )
    }
    pub(super) fn drag_feedback(&self, b: &Panels) -> Vec<AnyElement> {
        let Some(g) = b.gesture.as_ref() else {
            return vec![];
        };
        let Some(dest) = g.target.as_ref().filter(|d| d.window == self.id) else {
            return vec![];
        };
        let t = b.theme();
        let accent = if dest.valid { t.accent } else { t.warning };
        let tip = if let Handle::Tab(id) | Handle::Frame { id, .. } = &g.handle {
            format!("{} · {}", b.title(id), dest.label)
        } else {
            dest.label.clone()
        };
        let x = (dest.position.x + PAD + 13.)
            .min(self.metrics.get().width - 300.)
            .max(PAD);
        let y = (dest.position.y + TOP + 18.)
            .min(self.metrics.get().height - 55.)
            .max(TOP);
        let badge = div()
            .absolute()
            .left(px(x as f32))
            .top(px(y as f32))
            .px_3()
            .py_2()
            .rounded(px(8.))
            .shadow_md()
            .bg(rgb(accent))
            .text_color(rgb(t.surface))
            .font_weight(FontWeight::SEMIBOLD)
            .child(tip);
        let Some(frame) = dest.frame else {
            return vec![badge.into_any_element()];
        };
        let area = box_at(screen_rect(frame))
            .border_2()
            .border_color(rgb(accent))
            .rounded(px(t.radius))
            .bg(rgb(accent).alpha(0.15));
        vec![area.into_any_element(), badge.into_any_element()]
    }
    pub(super) fn message(&self, b: &Panels) -> Option<Div> {
        let t = b.theme();
        b.message.as_ref().map(|message| {
            div()
                .absolute()
                .bottom(px(18.))
                .left(px(20.))
                .bg(rgb(t.ink))
                .rounded(px(8.))
                .px_3()
                .py_2()
                .text_color(rgb(t.surface))
                .child(message.clone())
        })
    }
}

fn logo(accent: u32) -> Div {
    let tile = |w, h| div().w(px(w)).h(px(h)).rounded(px(3.)).bg(rgb(accent));
    div().flex().gap(px(2.)).child(tile(10., 26.)).child(
        div()
            .flex()
            .flex_col()
            .gap(px(2.))
            .child(tile(14., 15.))
            .child(tile(14., 9.)),
    )
}
