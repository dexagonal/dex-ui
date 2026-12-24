use super::*;
use dex_panels::{Command, Group};
use geometry::{screen_rect, strip, tab_slots};
use gpui::{
    AnyElement, CursorStyle, Div, FontWeight, MouseButton, Role, Stateful, div, prelude::*, px, rgb,
};
use input::Request;
use pointer::Handle;
use view::box_at;

pub(super) fn with_separator(bar: Div, h: &Header, theme: Theme) -> Div {
    let line = h.separator;
    let thickness = line.extent();
    if thickness == 0. || h.position == HeaderPosition::Hidden {
        return bar;
    }
    let bar = bar.border_color(rgb(line.color.unwrap_or(theme.line)));
    if h.position == HeaderPosition::Bottom {
        bar.border_t(px(thickness))
    } else {
        bar.border_b(px(thickness))
    }
}

#[derive(Clone, Copy)]
pub(super) struct Parts<'a> {
    pub window: &'a PanelWindow,
    pub board: &'a Panels,
    pub id: &'a str,
    pub compact: bool,
    pub floating: bool,
    pub collapsed: Option<dex_panels::Axis>,
}
impl Parts<'_> {
    pub fn render(
        self,
        part: Part,
        selected: bool,
        label: &str,
        element: impl IntoElement,
    ) -> AnyElement {
        let child = element.into_any_element();
        let Some(render) = &self.board.appearance().component else {
            return child;
        };
        render(
            PartContext {
                part,
                id: self.id,
                source: self.board.displayed_layout().source(self.id),
                window: &self.window.id,
                theme: self.board.theme(),
                label,
                selected,
                compact: self.compact,
                floating: self.floating,
                collapsed: self.collapsed,
            },
            child,
        )
    }
}
impl PanelWindow {
    pub(super) fn parts<'a>(
        &'a self,
        board: &'a Panels,
        id: &'a str,
        scene: &Projection,
    ) -> Parts<'a> {
        Parts {
            window: self,
            board,
            id,
            compact: scene.compact,
            collapsed: None,
            floating: board.appearance().component.is_some()
                && board
                    .displayed_layout()
                    .owner(id)
                    .is_ok_and(|w| w.floats.iter().any(|f| f.id == id)),
        }
    }
    fn tab(
        &self,
        g: &Group,
        parts: Parts,
        s: &PanelStyle,
        width: f64,
        height: f32,
    ) -> Stateful<Div> {
        let b = parts.board;
        let id = parts.id;
        let selected = id == g.active;
        let p = b.policy(id);
        let h = &s.header;
        let drag = p.movable && p.drag;
        let t = b.theme();
        let color = h.color.unwrap_or(t.ink);
        let inactive = h.inactive.unwrap_or(t.muted);
        let selection = h.selection.unwrap_or(t.selection);
        let label = b.title(id);
        let moving = b.moving(id);
        let board = self.panels.clone();
        let win = self.id.clone();
        let target = id.to_owned();
        let mut tab = div()
            .id(format!("tab-{id}"))
            .role(Role::Tab)
            .aria_selected(selected)
            .aria_label(label.clone())
            .focusable()
            .tab_stop(selected)
            .flex()
            .items_center()
            .gap(px(6.))
            .flex_shrink_0()
            .h(px((height - 2.).max(0.)))
            .w(px(width as f32))
            .px(px(h.tab_padding))
            .text_size(px(h.size))
            .font_weight(FontWeight(h.weight))
            .when_some(h.font.clone(), |d, f| d.font_family(f))
            .text_color(rgb(if selected { color } else { inactive }))
            .overflow_hidden()
            .cursor(if drag && h.drag.tabs() {
                CursorStyle::OpenHand
            } else {
                CursorStyle::PointingHand
            })
            .hover(move |d| d.bg(rgb(selection)))
            .focus_visible(move |d| d.bg(rgb(selection)))
            .when(moving, |tab| tab.bg(rgb(selection)))
            .on_mouse_down(MouseButton::Right, move |_, _, cx| {
                board.update(cx, |b, cx| {
                    b.request(&win, Request::Open(Menu::Panel(target.clone())), cx)
                });
            });
        if drag && h.drag.tabs() {
            tab = tab.on_mouse_down(MouseButton::Left, self.start(Handle::Tab(id.into())))
        } else {
            tab = tab.on_click(self.click(Request::Command(Command::Focus { id: id.into() })));
        }
        if selected {
            tab = match h.tab_style {
                TabStyle::Underline if g.tabs.len() > 1 => {
                    tab.border_b_2().border_color(rgb(t.accent))
                }
                TabStyle::Pill => tab
                    .h(px((height - 8.).max(0.)))
                    .rounded_full()
                    .bg(rgb(selection)),
                TabStyle::Boxed => tab
                    .h(px((height - 8.).max(0.)))
                    .rounded(px(5.))
                    .bg(rgb(selection))
                    .border_1()
                    .border_color(rgb(t.accent)),
                _ => tab,
            }
        }
        let grip = || {
            let handle = if g.floating {
                Handle::Frame {
                    id: id.into(),
                    rect: g.rect,
                    size: false,
                }
            } else {
                Handle::Tab(id.into())
            };
            div()
                .h_full()
                .flex()
                .items_center()
                .cursor(CursorStyle::OpenHand)
                .text_color(rgb(if selected { t.accent } else { inactive }))
                .on_mouse_down(MouseButton::Left, self.start(handle))
                .child(parts.render(
                    Part::DragHandle,
                    selected,
                    &b.t("Drag panel"),
                    div().child("⠿"),
                ))
        };
        let show = drag && matches!(h.drag, DragSource::All | DragSource::Handle);
        tab.when(show && h.grip == Grip::Left, |d| d.child(grip()))
            .child(parts.render(
                Part::Tab,
                selected,
                &label,
                div().truncate().child(label.clone()),
            ))
            .when(show && h.grip == Grip::Right, |d| d.child(grip()))
    }

    fn header(&self, g: &Group, parts: Parts, s: &PanelStyle) -> AnyElement {
        let (b, id) = (parts.board, parts.id);
        let t = b.theme();
        let p = b.policy(id);
        let h = &s.header;
        let area = strip(g, s);
        let tab_height = area.h as f32 - h.separator.extent();
        let mut bar = div()
            .size_full()
            .flex()
            .items_center()
            .map(|bar| with_separator(bar, h, t))
            .when_some(h.background, |d, c| d.bg(rgb(c)))
            .px(px(h.padding));
        for (i, (tab, r)) in tab_slots(g, s).iter().enumerate() {
            let style = if tab == id {
                s.clone()
            } else {
                b.style(g, tab)
            };
            if i > 0 {
                bar = bar.child(div().flex_shrink_0().w(px(h.tab_gap)))
            }
            bar = bar.child(self.tab(g, Parts { id: tab, ..parts }, &style, r.w, tab_height))
        }
        let mut space = div().flex_1().h_full();
        if p.movable && p.drag && h.drag.title() {
            let handle = if g.floating {
                Handle::Frame {
                    id: id.into(),
                    rect: g.rect,
                    size: false,
                }
            } else {
                Handle::Tab(id.into())
            };
            space = space
                .cursor(CursorStyle::OpenHand)
                .on_mouse_down(MouseButton::Left, self.start(handle));
        }
        let mut actions = div().flex().items_center().flex_shrink_0();
        if g.rect.w >= 255. && !parts.compact && p.movable && p.transfer && b.options.allow_windows
        {
            actions = actions.child(
                self.button(b, "↗".into(), Request::Action(Action::Extract, id.into()))
                    .aria_label(b.t(Action::Extract.label()))
                    .text_size(px(17.)),
            )
        }
        actions = actions.child(
            self.button(b, "•••".into(), Request::Open(Menu::Panel(id.into())))
                .aria_label(b.t(Action::Menu.label()))
                .text_size(px(11.)),
        );
        bar = bar
            .child(space)
            .child(parts.render(Part::Actions, true, "", actions));
        // A path paints its own edge. A rectangular Div reserves that edge in layout.
        let inset = if matches!(s.shape, Shape::Square | Shape::Theme) {
            s.border.width as f64
        } else {
            0.
        };
        let relative = dex_panels::Rect {
            x: area.x - g.rect.x - inset,
            y: area.y - g.rect.y - inset,
            ..area
        };
        box_at(relative)
            .overflow_hidden()
            .child(parts.render(Part::Header, true, &b.title(id), bar))
            .into_any_element()
    }

    pub(super) fn group(
        &self,
        g: &Group,
        b: &Panels,
        compact: bool,
        s: &PanelStyle,
    ) -> Stateful<Div> {
        let id = &g.active;
        let parts = Parts {
            window: self,
            board: b,
            id,
            compact,
            floating: g.floating,
            collapsed: g.collapsed,
        };
        let base = box_at(screen_rect(g.rect))
            .id(format!("panel-{id}"))
            .occlude();
        let surface = material::surface(base, b, g, s);
        surface
            .when(b.appearance().component.is_some(), |d| {
                d.child(parts.render(
                    Part::Surface,
                    true,
                    &b.title(id),
                    div().absolute().inset_0(),
                ))
            })
            .map(|surface| match g.collapsed {
                Some(axis) => surface.child(self.rail(g, parts, axis)),
                None if s.header.position != HeaderPosition::Hidden => {
                    surface.child(self.header(g, parts, s))
                }
                None => surface,
            })
    }
}
impl Panels {
    pub(crate) fn moving(&self, id: &str) -> bool {
        self.gesture.as_ref().is_some_and(
            |g| matches!(&g.handle,Handle::Tab(panel)|Handle::Frame{id:panel,..} if panel==id),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn custom_parts_use_the_subject_even_if_a_different_tab_has_focus() {
        let tab = Handle::Tab("tool".into());
        let panel = Menu::Panel("tool".into());
        assert_eq!(tab.panel(), Some("tool"));
        assert_eq!(panel.subject("editor"), "tool");
        assert_eq!(Menu::Rules("log".into()).subject("editor"), "log");
        assert_eq!(Menu::Layout.subject("editor"), "editor");
    }
}
