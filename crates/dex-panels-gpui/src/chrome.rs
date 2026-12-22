use super::*;
use dex_panels::{Axis, Divider, Group, Rect};
use geometry::{PAD, TOP, screen_rect};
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
        let a = b.appearance();
        let thick = a.divider_thickness.unwrap_or(3.).clamp(0., 24.);
        let id = b.active(&self.id);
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
            self.parts(b, &id).render(
                Part::Divider,
                active,
                &b.t("Resize panels"),
                div()
                    .rounded_full()
                    .w(px(if x { thick } else { 30. }))
                    .h(px(if x { 30. } else { thick }))
                    .bg(rgb(if active {
                        t.accent
                    } else {
                        a.divider_color.unwrap_or(t.muted)
                    })
                    .alpha(if active || a.divider_color.is_some() {
                        1.
                    } else {
                        0.35
                    })),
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
        let a = b.appearance();
        let accent = if dest.valid {
            a.drop_color.unwrap_or(t.accent)
        } else {
            t.warning
        };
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
        let area = div()
            .size_full()
            .border_2()
            .border_color(rgb(accent))
            .rounded(px(a.drop_radius.unwrap_or(t.radius).clamp(0., 128.)))
            .bg(rgb(accent).alpha(a.drop_opacity.unwrap_or(0.15).clamp(0., 1.)));
        let id = b.active(&self.id);
        let overlay = box_at(screen_rect(frame)).child(self.parts(b, &id).render(
            Part::DropIndicator,
            dest.valid,
            &dest.label,
            area,
        ));
        vec![overlay.into_any_element(), badge.into_any_element()]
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
