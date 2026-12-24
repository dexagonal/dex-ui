use super::*;
use dex_panels::Zone;
use gpui::{AnyElement, FontWeight, MouseButton, Role, div, prelude::*, px, rgb};
use input::{Request, Rule};
use pointer::placement;

pub(super) const MENU_CONTEXT: &str = "DexPanelsPopup";
struct MenuBindings;
impl gpui::Global for MenuBindings {}

/// Keep a host's normal Tab traversal outside the active popup. While open,
/// Tab and Shift-Tab belong to the menu, move or resize handlers.
pub(super) fn register_bindings(cx: &mut gpui::App) {
    if !cx.has_global::<MenuBindings>() {
        cx.bind_keys(
            ["tab", "shift-tab"]
                .map(|key| gpui::KeyBinding::new(key, gpui::NoAction {}, Some(MENU_CONTEXT))),
        );
        cx.set_global(MenuBindings);
    }
}

fn format_shortcut(binding: &str, translate: impl Fn(&str) -> String) -> String {
    let mac = cfg!(target_os = "macos");
    // GPUI spells the minus key as a second dash, e.g. ctrl--.
    binding
        .split_terminator('-')
        .map(|part| match part {
            "ctrl" if mac => "⌃".into(),
            "alt" if mac => "⌥".into(),
            "shift" if mac => "⇧".into(),
            "cmd" if mac => "⌘".into(),
            "ctrl" if cfg!(windows) => translate("Control"),
            "cmd" if cfg!(windows) => translate("Win"),
            "ctrl" => translate("Ctrl"),
            "alt" => translate("Alt"),
            "shift" => translate("Shift"),
            "cmd" => translate("Meta"),
            "space" | " " => translate("Space"),
            "up" => "↑".into(),
            "down" => "↓".into(),
            "left" => "←".into(),
            "right" => "→".into(),
            "" => "-".into(),
            key => key.to_uppercase(),
        })
        .collect::<Vec<_>>()
        .join(if mac { "" } else { " + " })
}

impl Panels {
    fn shortcut_label(&self, action: Action) -> String {
        format_shortcut(&self.keys()[action.id()], |label| self.t(label))
    }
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
            .detail(b.shortcut_label(action))
    }
}

struct MenuRows<'a> {
    id: &'a str,
}
impl MenuRows<'_> {
    fn layout_rows(&self, b: &Panels) -> Vec<Row> {
        let mut rows = vec![];
        let current = b.active(self.id);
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
        for (index, (name, _)) in b.options.appearances.iter().enumerate() {
            rows.push(Row::new(b.t(name), Request::Appearance(index)));
        }
        rows.push(Row::new(
            b.t(if b.dark() {
                "Use light theme"
            } else {
                "Use dark theme"
            }),
            Request::Theme,
        ));
        if let Ok(w) = b.layout().surface(self.id) {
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
        let p = b.policy(id);
        let floating = b
            .layout()
            .owner(id)
            .is_ok_and(|w| w.floats.iter().any(|f| f.id == id));
        let compact = b.projection(self.id).is_ok_and(|p| p.compact);
        let zoom = b.hosts[self.id].zoom;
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
                    .detail(b.shortcut_label(Action::Float)),
                )
            }
            if b.options.allow_windows && p.transfer {
                rows.push(Row::action(b, Action::Extract, id));
                for window in b.hosts.keys().filter(|w| *w != self.id) {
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
        for action in [
            Action::SplitRight,
            Action::SplitBelow,
            Action::Clone,
            Action::CloseCopy,
        ] {
            if b.allows_view_action(action, id) {
                rows.push(Row::action(b, action, id));
            }
        }
        if let Some(command) = b.group_action(id) {
            let label = if matches!(command, Command::Expand { .. }) {
                "Expand group"
            } else {
                "Collapse group"
            };
            rows.push(
                Row::new(b.t(label), Request::Command(command))
                    .detail(b.shortcut_label(Action::ToggleGroup)),
            );
        }
        rows.push(Row::action(b, Action::PreviousPane, id));
        rows.push(Row::action(b, Action::NextPane, id));
        rows.push(Row::action(b, Action::Keys, id));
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
        let p = b.policy(id);
        [
            ("Move", Rule::Move, p.movable),
            ("Drag", Rule::Drag, p.drag),
            ("Resize", Rule::Resize, p.resize),
            ("Move between windows", Rule::Transfer, p.transfer),
            ("Float", Rule::Float, p.float),
            ("Split into a new pane", Rule::Split, p.split),
            ("Clone as tab", Rule::Clone, p.clone_tab),
            (
                "Drag outside to open a window",
                Rule::TearOff,
                !b.tear_off_disabled().contains(b.layout().source(id)),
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
                b.shortcut_label(action)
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
}

impl Panels {
    pub(super) fn navigate_menu(
        &mut self,
        window: &str,
        menu: &Menu,
        event: &gpui::KeyDownEvent,
        cx: &mut Context<Self>,
    ) -> bool {
        let key = &event.keystroke;
        let m = key.modifiers;
        if m.control || m.alt || m.platform {
            return false;
        }
        // Render and activate the same filtered actions, including per-panel policy.
        let (_, _, mut rows) = MenuRows { id: window }.menu_rows(self, menu);
        let count = rows.len();
        if count == 0 {
            return false;
        }
        let current = self.menu_index.min(count - 1);
        self.menu_index = match key.key.as_str() {
            "home" => 0,
            "end" => count - 1,
            "up" => (current + count - 1) % count,
            "tab" if m.shift => (current + count - 1) % count,
            "down" | "tab" => (current + 1) % count,
            "enter" | "space" | " " => {
                if !event.is_held {
                    self.request(window, rows.swap_remove(current).request, cx);
                }
                return true;
            }
            letter if letter.chars().count() == 1 => {
                let prefix = letter.to_lowercase();
                (1..=count)
                    .map(|d| (current + d) % count)
                    .find(|i| rows[*i].label.to_lowercase().starts_with(&prefix))
                    .unwrap_or(current)
            }
            _ => return false,
        };
        cx.notify();
        true
    }
}

impl PanelWindow {
    pub(super) fn sync_menu_focus(&mut self, window: &mut gpui::Window, cx: &mut gpui::App) {
        let b = self.panels.read(cx);
        let Some((_, menu)) = b.menu.as_ref().filter(|(origin, menu)| {
            origin == &self.id
                && matches!(
                    menu,
                    Menu::Layout | Menu::Panel(_) | Menu::Rules(_) | Menu::Keys(_)
                )
        }) else {
            if let Some(back) = self.menu_back.take()
                && self.menu_focus.iter().any(|f| f.is_focused(window))
            {
                window.focus(&back, cx);
            }
            return;
        };
        let index = b.menu_index;
        let header = 1 + usize::from(matches!(menu, Menu::Keys(_)));
        if self.menu_back.is_none() {
            self.menu_back = Some(window.focused(cx).unwrap_or_else(|| self.focus.clone()));
        }
        while self.menu_focus.len() <= index {
            self.menu_focus.push(cx.focus_handle());
        }
        let target = &self.menu_focus[index];
        if !target.is_focused(window) {
            self.menu_scroll
                .scroll_to_item(if index == 0 { 0 } else { header + index });
            window.focus(target, cx);
        }
    }

    pub(super) fn menu(&self, b: &Panels, scene: &Projection) -> Option<AnyElement> {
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
        let (title, hint, rows) = MenuRows { id: &self.id }.menu_rows(b, menu);
        let navigable = !matches!(menu, Menu::Move { .. });
        let metrics = self.metrics.get();
        let card = div()
            .id("options")
            .role(if navigable { Role::Menu } else { Role::Dialog })
            .aria_label(title.clone())
            .occlude()
            .w(px((metrics.width as f32 - 36.).min(385.)))
            .max_h(px(metrics.height as f32 - 40.))
            .overflow_y_scroll()
            .when(navigable, |card| card.track_scroll(&self.menu_scroll))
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
                    .map(|(i, row)| self.row(b, i, row, navigable)),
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
        let active = b.active(&self.id);
        let id = menu.subject(&active);
        let selected = scene.groups.iter().any(|g| g.active == id);
        let card = self
            .parts(b, id, scene)
            .render(Part::Menu, selected, &b.title(id), card);
        Some(overlay.child(dim).child(card).into_any_element())
    }

    fn row(&self, b: &Panels, i: usize, row: Row, navigable: bool) -> AnyElement {
        let t = b.theme();
        div()
            .id(("option", i))
            .focusable()
            .tab_stop(!navigable || i == b.menu_index)
            .role(if navigable {
                Role::MenuItem
            } else {
                Role::Button
            })
            .when(navigable && i == b.menu_index, |r| {
                r.track_focus(&self.menu_focus[i])
                    .border_2()
                    .border_color(rgb(t.accent))
                    .bg(rgb(t.selection))
            })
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcut_labels_keep_minus_and_distinguish_unbound_keys() {
        let label = |binding| format_shortcut(binding, str::to_owned);
        assert_eq!(label(""), "");
        assert_eq!(
            label("alt--"),
            if cfg!(target_os = "macos") {
                "⌥-"
            } else {
                "Alt + -"
            }
        );
        let space = if cfg!(target_os = "macos") {
            "⌃⌥⇧⌘Space"
        } else if cfg!(windows) {
            "Control + Alt + Shift + Win + Space"
        } else {
            "Ctrl + Alt + Shift + Meta + Space"
        };
        assert_eq!(label("ctrl-alt-shift-cmd-space"), space);
    }
}
