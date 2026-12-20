use super::*;
use dex_panels::Zone;
use gpui::{AnyElement, FontWeight, MouseButton, Role, div, prelude::*, px, rgb};
use input::{Request, Rule};
use pointer::placement;

impl Panels {
    pub(super) fn host_name(&self, id: &str) -> String {
        if id == MAIN {
            self.t("Main window")
        } else {
            format!(
                "{} {}",
                self.t("Window"),
                id.strip_prefix("window-").unwrap_or(id)
            )
        }
    }
}

struct Row {
    label: String,
    detail: String,
    request: Request,
    active: bool,
}
impl Row {
    fn new(label: impl Into<String>, request: Request) -> Self {
        Self {
            label: label.into(),
            detail: String::new(),
            request,
            active: false,
        }
    }
    fn detail(mut self, value: impl Into<String>) -> Self {
        self.detail = value.into();
        self
    }
    fn active(mut self, value: bool) -> Self {
        self.active = value;
        self
    }
    fn action(b: &Panels, action: Action, id: &str) -> Self {
        Self::new(b.t(action.label()), Request::Action(action, id.to_owned()))
            .detail(b.keys()[action.id()].clone())
    }
}

impl PanelWindow {
    fn layout_rows(&self, b: &Panels) -> Vec<Row> {
        let mut rows = vec![];
        let current = b.active(&self.id);
        for (name, layout) in &b.options.presets {
            rows.push(Row::new(
                name,
                Request::Command(Command::Restore {
                    layout: layout.clone(),
                }),
            ))
        }
        if b.store.can_undo() {
            rows.push(Row::action(b, Action::Undo, &current))
        }
        if b.store.can_redo() {
            rows.push(Row::action(b, Action::Redo, &current))
        }
        if b.hosts.len() > 1 {
            rows.push(Row::action(b, Action::Gather, &current))
        }
        rows.push(Row::action(b, Action::Keys, &current));
        rows.push(Row::new(
            b.t(if b.dark() {
                "Use light theme"
            } else {
                "Use dark theme"
            }),
            Request::Theme,
        ));
        if let Ok(w) = b.layout().surface(&self.id) {
            for id in w.panels() {
                rows.push(
                    Row::new(
                        b.title(id),
                        Request::Command(Command::Focus { id: id.into() }),
                    )
                    .detail(b.t("Show panel"))
                    .active(id == current),
                );
            }
        }
        rows
    }

    fn panel_rows(&self, b: &Panels, id: &str) -> Vec<Row> {
        let mut rows = vec![];
        let p = &b.catalog()[id];
        let floating = b
            .layout()
            .owner(id)
            .is_ok_and(|w| w.floats.iter().any(|f| f.id == id));
        let compact = b.projection(&self.id).is_ok_and(|p| p.compact);
        let zoom = b.hosts[&self.id].zoom;
        rows.push(Row::new(
            b.t(if zoom { "Exit focus" } else { "Focus panel" }),
            Request::Zoom(id.into()),
        ));
        if p.movable {
            if !b.placements(id).is_empty() {
                rows.push(Row::action(b, Action::Move, id))
            }
            if floating || p.float && !compact {
                rows.push(
                    Row::new(
                        b.t(if floating {
                            "Dock panel"
                        } else {
                            "Float panel"
                        }),
                        Request::Action(Action::Float, id.into()),
                    )
                    .detail(b.keys()[Action::Float.id()].clone()),
                )
            }
            if b.options.allow_windows && p.transfer {
                rows.push(Row::action(b, Action::Extract, id));
                for window in b.hosts.keys().filter(|w| *w != &self.id) {
                    rows.push(Row::new(
                        format!("{} · {}", b.t("Move to"), b.host_name(window)),
                        Request::Command(Command::Place {
                            id: id.into(),
                            window: window.clone(),
                            target: None,
                            zone: Zone::Stack,
                            drag: false,
                        }),
                    ))
                }
            }
        }
        if p.resize && !compact {
            rows.push(Row::action(b, Action::Resize, id))
        }
        if b.options.edit_policies {
            rows.push(Row::new(
                b.t("Panel permissions"),
                Request::Open(Menu::Rules(id.into())),
            ))
        }
        rows.push(Row::new(
            b.t("All panels and layouts"),
            Request::Open(Menu::Layout),
        ));
        rows
    }

    fn rules(&self, b: &Panels, id: &str) -> Vec<Row> {
        let p = &b.catalog()[id];
        [
            ("Move", Rule::Move, p.movable),
            ("Drag", Rule::Drag, p.drag),
            ("Resize", Rule::Resize, p.resize),
            ("Move between windows", Rule::Transfer, p.transfer),
            ("Float", Rule::Float, p.float),
            (
                "Drag outside to open a window",
                Rule::TearOff,
                !b.tear_off_disabled().contains(id),
            ),
        ]
        .into_iter()
        .filter(|(_, key, _)| {
            !matches!(key, Rule::TearOff)
                || (b.options.allow_windows
                    && b.options.allow_tear_off
                    && p.movable
                    && p.drag
                    && p.transfer)
        })
        .map(|(label, key, on)| {
            Row::new(b.t(label), Request::Toggle(id.into(), key))
                .detail(b.t(if on { "On" } else { "Off" }))
                .active(on)
        })
        .collect()
    }
    fn shortcuts(&self, b: &Panels, capture: Option<Action>) -> Vec<Row> {
        let mut rows = vec![];
        for action in ACTIONS {
            let key = &b.keys()[action.id()];
            let selected = capture == Some(action);
            let detail = if selected {
                b.t("Press keys")
            } else if key.is_empty() {
                b.t("Unassigned")
            } else {
                key.clone()
            };
            rows.push(
                Row::new(b.t(action.label()), Request::Open(Menu::Keys(Some(action))))
                    .detail(detail)
                    .active(selected),
            )
        }
        rows.push(Row::new(b.t("Restore defaults"), Request::Defaults));
        rows
    }
    fn move_rows(&self, b: &Panels, id: &str, index: usize, zone: Zone) -> Vec<Row> {
        let mut rows = vec![];
        let targets = b.placements(id);
        let show_relative = targets.get(index).is_some_and(|(_, t)| t.is_some());
        for (i, (w, t)) in targets.into_iter().enumerate() {
            let name = t
                .map(|t| b.title(&t))
                .unwrap_or_else(|| b.t("Entire window"));
            rows.push(
                Row::new(
                    name,
                    Request::Open(Menu::Move {
                        panel: id.to_owned(),
                        index: i,
                        zone,
                    }),
                )
                .detail(b.host_name(&w))
                .active(i == index),
            );
        }
        for item in [
            Zone::Left,
            Zone::Right,
            Zone::Top,
            Zone::Bottom,
            Zone::Stack,
            Zone::Before,
            Zone::After,
        ] {
            if !show_relative && matches!(item, Zone::Before | Zone::After) {
                continue;
            }
            rows.push(
                Row::new(
                    b.t(placement(item)),
                    Request::Open(Menu::Move {
                        panel: id.into(),
                        index,
                        zone: item,
                    }),
                )
                .active(zone == item),
            );
        }
        rows.push(Row::new(b.t("Apply move"), Request::Confirm).detail(b.t("Enter")));
        rows
    }
    fn menu_rows(&self, b: &Panels, menu: &Menu) -> (String, String, Vec<Row>) {
        match menu{
            Menu::Layout=>(b.t("Layout"),String::new(),self.layout_rows(b)),
            Menu::Panel(id)=>(b.title(id),String::new(),self.panel_rows(b,id)),
            Menu::Keys(a)=>(b.t("Keyboard shortcuts"),b.t("Select a shortcut and press new keys. Backspace clears a binding."),self.shortcuts(b,*a)),
            Menu::Rules(id)=>(format!("{} · {}",b.title(id),b.t("Panel permissions")),String::new(),self.rules(b,id)),
            Menu::Move{panel,index,zone}=>(format!("{} · {}",b.t("Move panel"),b.title(panel)),b.t("Tab changes the destination. Arrows split, Space stacks, Enter confirms and Esc cancels."),self.move_rows(b,panel,*index,*zone)),
            Menu::Resize(_)|Menu::Frame(_)=>unreachable!(),
        }
    }

    pub(super) fn menu(&self, b: &Panels) -> Option<AnyElement> {
        let (origin, menu) = b.menu.as_ref()?;
        if origin != &self.id {
            return None;
        }
        let t = b.theme();
        if matches!(menu, Menu::Resize(_) | Menu::Frame(_)) {
            let hint = if matches!(menu, Menu::Frame(_)) {
                "Arrows resize the float. Esc exits."
            } else {
                "Tab selects a divider. Arrows resize. Enter centres. Esc exits."
            };
            return Some(
                div()
                    .absolute()
                    .bottom(px(18.))
                    .left(px(18.))
                    .rounded_md()
                    .bg(rgb(t.ink))
                    .text_color(rgb(t.surface))
                    .px_3()
                    .py_2()
                    .child(b.t(hint))
                    .into_any_element(),
            );
        }
        let (title, hint, rows) = self.menu_rows(b, menu);
        let metrics = self.metrics.get();
        let card = div()
            .id("options")
            .role(Role::Dialog)
            .aria_label(title.clone())
            .occlude()
            .w(px((metrics.width as f32 - 36.).min(385.)))
            .max_h(px(metrics.height as f32 - 40.))
            .overflow_y_scroll()
            .bg(rgb(t.surface))
            .border_1()
            .border_color(rgb(t.line))
            .rounded(px(t.radius))
            .p(px(12.))
            .shadow_lg()
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .px_2()
                    .mb_2()
                    .child(
                        div()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_size(px(16.))
                            .child(title),
                    )
                    .child(
                        self.button(b, "×".into(), Request::Close)
                            .aria_label(b.t("Close"))
                            .text_size(px(18.)),
                    ),
            )
            .when(!hint.is_empty(), |card| {
                card.child(
                    div()
                        .px_2()
                        .mb_2()
                        .text_size(px(12.))
                        .text_color(rgb(t.muted))
                        .child(hint),
                )
            })
            .children(
                rows.into_iter()
                    .enumerate()
                    .map(|(i, row)| self.row(b, i, row)),
            );
        let board = self.panels.clone();
        let overlay = div()
            .absolute()
            .inset_0()
            .flex()
            .items_center()
            .justify_center();
        let dim = div()
            .absolute()
            .inset_0()
            .occlude()
            .bg(rgb(0x151739).alpha(0.27))
            .on_mouse_down(MouseButton::Left, move |_, _, cx| {
                board.update(cx, |b, cx| {
                    b.menu = None;
                    cx.notify()
                })
            });
        Some(overlay.child(dim).child(card).into_any_element())
    }

    fn row(&self, b: &Panels, i: usize, row: Row) -> AnyElement {
        let t = b.theme();
        div()
            .id(("option", i))
            .focusable()
            .tab_stop(true)
            .role(Role::Button)
            .aria_label(format!("{} {}", row.label, row.detail))
            .h(px(36.))
            .w_full()
            .flex()
            .items_center()
            .justify_between()
            .px_2()
            .rounded_md()
            .cursor_pointer()
            .hover(move |s| s.bg(rgb(t.canvas)))
            .focus_visible(move |s| s.bg(rgb(t.selection)))
            .when(row.active, |r| {
                r.bg(rgb(t.selection)).text_color(rgb(t.accent))
            })
            .on_click(self.click(row.request))
            .child(row.label)
            .child(
                div()
                    .text_size(px(12.))
                    .text_color(rgb(if row.active { t.accent } else { t.muted }))
                    .child(row.detail),
            )
            .into_any_element()
    }
}
