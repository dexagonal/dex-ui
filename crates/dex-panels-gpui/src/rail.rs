use super::*;
use dex_panels::{Axis, Group};
use gpui::{
    App, Div, IntoElement, Render, RenderOnce, Role, ScrollHandle, Stateful, Window, div,
    prelude::*, px, rgb,
};
use header::Parts;
use input::Request;
use unicode_segmentation::UnicodeSegmentation;

#[derive(IntoElement)]
struct TabList {
    tabs: Stateful<Div>,
    active: usize,
}
impl RenderOnce for TabList {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        // The parent panel is keyed by its active tab. Reveal once per selection
        // and preserve a manual scroll when an overlay or background repaints.
        let handle = window.use_state(cx, |_, _| {
            let handle = ScrollHandle::new();
            handle.scroll_to_item(self.active);
            handle
        });
        self.tabs.track_scroll(handle.read(cx))
    }
}

// GPUI text runs cannot rotate. Stack whole graphemes and keep the full title
// in the tooltip and accessible name even when an unusually long title clips.
fn vertical_label(title: &str) -> (String, usize) {
    let mut glyphs = title.graphemes(true);
    let mut lines: Vec<_> = glyphs.by_ref().take(12).collect();
    if glyphs.next().is_some() {
        lines[11] = "…";
    }
    (lines.join("\n"), lines.len())
}

struct TabTitle(String, Theme);

impl Render for TabTitle {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .rounded_md()
            .px_2()
            .py_1()
            .shadow_md()
            .bg(rgb(self.1.surface))
            .text_color(rgb(self.1.ink))
            .text_size(px(13.))
            .child(self.0.clone())
    }
}

impl PanelWindow {
    pub(super) fn rail(&self, group: &Group, parts: Parts, axis: Axis) -> Div {
        let b = parts.board;
        let side = axis == Axis::X;
        let title = b.t("Expand group");
        let expand = self
            .button(
                b,
                if side { "↔" } else { "↕" }.into(),
                Request::Command(Command::Expand {
                    id: group.active.clone(),
                    select: false,
                }),
            )
            .aria_label(title)
            .size(px(36.))
            .flex_shrink_0();
        let tabs = div()
            .id("collapsed-tabs")
            .role(Role::TabList)
            .flex()
            .min_w_0()
            .min_h_0()
            .flex_1()
            .items_center()
            .map(|tabs| {
                if side {
                    tabs.flex_col().overflow_y_scroll()
                } else {
                    tabs.overflow_x_scroll()
                }
            })
            .children(
                group
                    .tabs
                    .iter()
                    .map(|id| self.rail_tab(Parts { id, ..parts }, group, side)),
            );
        div()
            .size_full()
            .flex()
            .items_center()
            .p(px(2.))
            .when(side, |d| d.flex_col())
            .child(TabList {
                tabs,
                active: group
                    .tabs
                    .iter()
                    .position(|id| id == &group.active)
                    .unwrap_or_default(),
            })
            .child(expand)
    }

    fn rail_tab(&self, parts: Parts, group: &Group, side: bool) -> Stateful<Div> {
        let b = parts.board;
        let t = b.theme();
        let id = parts.id;
        let selected = id == group.active;
        let rule = b.style(group, id).collapse;
        let label = b.title(id);
        let title = label.clone();
        let source = b.displayed_layout().source(id);
        let icon = b.options.icons.get(source).filter(|s| !s.is_empty());
        let with_icon = rule.tabs != CollapsedTabs::Labels
            && (icon.is_some() || rule.tabs == CollapsedTabs::Icons);
        let with_label = rule.tabs != CollapsedTabs::Icons;
        let (text, lines) = if side && with_label {
            vertical_label(&label)
        } else {
            (label.clone(), 0)
        };
        let tab =
            div()
                .flex()
                .min_w_0()
                .items_center()
                .when(side, |d| d.flex_col())
                .gap(px(if side { 1. } else { 6. }))
                .when(with_icon, |d| {
                    d.child(div().flex_shrink_0().text_size(px(16.)).child(
                        icon.cloned().unwrap_or_else(|| {
                            label.graphemes(true).next().unwrap_or("?").to_owned()
                        }),
                    ))
                })
                .when(with_label, |d| {
                    let title = if side {
                        div().line_height(px(14.)).text_center()
                    } else {
                        div().truncate()
                    };
                    d.child(title.child(text))
                });
        let panel = id.to_owned();
        let window = self.id.clone();
        let model = self.panels.clone();
        div()
            .id(format!("rail-tab-{id}"))
            .role(Role::Tab)
            .aria_label(label.clone())
            .aria_selected(selected)
            .focusable()
            .tab_stop(selected)
            .cursor_pointer()
            .flex()
            .flex_shrink_0()
            .items_center()
            .justify_center()
            .rounded(px(7.))
            .h(px(
                (14. * lines as f32 + if with_icon { 38. } else { 14. }).max(36.)
            ))
            .text_size(px(13.))
            .map(|d| {
                if side || !with_label {
                    d.w(px(36.))
                } else {
                    d.px(px(10.)).max_w(px(180.))
                }
            })
            .text_color(rgb(if selected { t.accent } else { t.muted }))
            .border_1()
            .border_color(gpui::transparent_black())
            .when(selected, |d| d.bg(rgb(t.selection)))
            .hover(move |d| d.bg(rgb(t.selection)).text_color(rgb(t.ink)))
            .focus_visible(move |d| d.border_color(rgb(t.accent)))
            .tooltip(move |_, cx: &mut App| cx.new(|_| TabTitle(title.clone(), t)).into())
            .when(rule.hover != StripAction::None, |tab| {
                tab.on_hover(move |inside, _, cx| {
                    model.update(cx, |b, cx| {
                        if *inside {
                            b.hover_tab(&window, &panel, rule, cx)
                        } else {
                            b.leave_tab(&panel, cx)
                        }
                    });
                })
            })
            .on_click(self.click(Request::Strip(id.into(), rule.click)))
            .child(parts.render(Part::Tab, selected, &label, tab))
    }
}

#[test]
fn vertical_labels_preserve_graphemes_and_bound_long_titles() {
    assert_eq!(
        vertical_label("A\u{301}日👩🏽‍💻"),
        ("A\u{301}\n日\n👩🏽‍💻".into(), 3)
    );
    let (text, count) = vertical_label("A long title with a suffix");
    assert_eq!(count, 12);
    assert!(text.ends_with('…'));
}
