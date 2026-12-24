use super::*;
use dex_panels::{Rect, Zone};
use gpui::KeyDownEvent;
use options::chord;

#[derive(Clone, Debug)]
pub(super) enum Menu {
    Layout,
    Panel(String),
    Keys(Option<Action>),
    Rules(String),
    Move {
        panel: String,
        index: usize,
        zone: Zone,
    },
    Resize(usize),
    Frame(String),
}
impl Menu {
    pub(super) fn subject<'a>(&'a self, active: &'a str) -> &'a str {
        match self {
            Self::Panel(id) | Self::Frame(id) | Self::Rules(id) | Self::Move { panel: id, .. } => {
                id
            }
            _ => active,
        }
    }
}

#[derive(Clone, Debug)]
pub(super) enum Request {
    Open(Menu),
    Close,
    Strip(String, StripAction),
    ClosePreview,
    Action(Action, String),
    Command(Command),
    Zoom(String),
    Theme,
    Appearance(usize),
    Toggle(String, Rule),
    Defaults,
    Confirm,
}
#[derive(Clone, Copy, Debug)]
pub(super) enum Rule {
    Move,
    Drag,
    Resize,
    Split,
    Clone,
    Float,
    Transfer,
    TearOff,
}

impl Panels {
    fn switch_rule(&mut self, id: String, rule: Rule, cx: &mut Context<Self>) {
        if !self.options.edit_policies {
            return;
        }
        let id = self.layout().source(&id).to_owned();
        let mut policies = self.catalog().clone();
        let Some(p) = policies.get_mut(&id) else {
            return;
        };
        let f = match rule {
            Rule::Move => &mut p.movable,
            Rule::Drag => &mut p.drag,
            Rule::Resize => &mut p.resize,
            Rule::Split => &mut p.split,
            Rule::Clone => &mut p.clone_tab,
            Rule::Float => &mut p.float,
            Rule::Transfer => &mut p.transfer,
            Rule::TearOff => {
                if let Err(e) = self.set_tear_off(&id, self.tear_off_disabled().contains(&id), cx) {
                    self.refusal(e, cx)
                }
                return;
            }
        };
        *f = !*f;
        if let Err(e) = self.configure(policies, cx) {
            self.refusal(e, cx)
        }
    }

    pub(super) fn placements(&self, id: &str) -> Vec<(String, Option<String>)> {
        let Ok(current) = self.layout().owner(id) else {
            return vec![];
        };
        let mut list = vec![];
        for w in &self.layout().windows {
            if w.id != current.id && !self.policy(id).transfer {
                continue;
            }
            let mut ids = vec![];
            if let Some(tree) = &w.root {
                tree.collect(&mut ids)
            }
            for target in ids.iter().filter(|t| **t != id) {
                list.push((w.id.clone(), Some(target.to_string())))
            }
            if current.id != w.id || w.panels().len() > 1 || !w.floats.is_empty() {
                list.push((w.id.clone(), None))
            }
        }
        list
    }
    pub(super) fn destination(&self) -> Option<Command> {
        let (_, Menu::Move { panel, index, zone }) = self.menu.as_ref()? else {
            return None;
        };
        let (window, target) = self.placements(panel).get(*index)?.clone();
        Some(Command::Place {
            id: panel.clone(),
            window,
            target,
            zone: *zone,
            drag: false,
        })
    }

    pub(super) fn request(&mut self, window: &str, request: Request, cx: &mut Context<Self>) {
        self.message = None;
        match request {
            Request::Open(menu) => {
                self.clear_preview();
                self.menu_index = match &menu {
                    Menu::Keys(Some(action)) => {
                        ACTIONS.iter().position(|a| a == action).unwrap_or(0)
                    }
                    _ => 0,
                };
                self.menu = Some((window.into(), menu))
            }
            Request::Close => self.menu = None,
            Request::Strip(id, action) => self.strip_action(window, id, action, false, cx),
            Request::ClosePreview => self.clear_preview(),
            Request::Action(action, id) => self.invoke(window, &id, action, cx),
            Request::Command(command) => self.perform(command, cx),
            Request::Zoom(panel) => {
                if !panel.is_empty() {
                    self.perform(Command::Focus { id: panel }, cx)
                }
                if let Some(w) = self.hosts.get_mut(window) {
                    w.zoom = !w.zoom
                }
                self.menu = None
            }
            Request::Appearance(index) => {
                self.menu = None;
                if let Some((_, a)) = self.options.appearances.get(index) {
                    self.set_appearance(a.clone(), cx)
                }
            }
            Request::Theme => {
                self.menu = None;
                self.set_dark(!self.dark(), cx)
            }
            Request::Toggle(id, rule) => self.switch_rule(id, rule, cx),
            Request::Defaults => {
                let _ = self.set_keys(default_shortcuts(), cx);
            }
            Request::Confirm => {
                if let Some(action) = self.destination() {
                    self.perform(action, cx)
                }
            }
        }
        cx.notify();
    }
    fn cycle(&mut self, window: &str, id: &str, previous: bool, cx: &mut Context<Self>) {
        let Ok(w) = self.layout().surface(window) else {
            return;
        };
        // Raising the selected float must not change its position in the cycle.
        let mut list = w.panels();
        let docked = list.len() - w.floats.len();
        list[docked..].sort_unstable();
        if list.is_empty() {
            return;
        }
        let i = list.iter().position(|t| t == &id).unwrap_or_default();
        let offset = if previous { list.len() - 1 } else { 1 };
        self.perform(
            Command::Focus {
                id: list[(i + offset) % list.len()].into(),
            },
            cx,
        );
        self.activate_owner(cx)
    }
    fn cycle_panes(&mut self, id: &str, previous: bool, cx: &mut Context<Self>) {
        let mut panes = Vec::new();
        for window in &self.layout().windows {
            let Ok(mut scene) = self.projection(&window.id) else {
                continue;
            };
            // Focusing a float raises it. Keep keyboard order independent of z-order.
            scene.groups.sort_by(|a, b| {
                a.floating
                    .then_some(&a.active)
                    .cmp(&b.floating.then_some(&b.active))
            });
            panes.extend(scene.groups);
        }
        let count = panes.len();
        if count == 0 {
            return;
        }
        let current = panes.iter().position(|g| g.tabs.iter().any(|t| t == id));
        let offset = if previous { count - 1 } else { 1 };
        let index = current.map_or(if previous { count - 1 } else { 0 }, |i| {
            (i + offset) % count
        });
        let id = panes[index].active.clone();
        self.perform(Command::Focus { id }, cx);
        self.activate_owner(cx)
    }
    fn float_or_dock(&mut self, window: &str, id: String, cx: &mut Context<Self>) {
        if self
            .layout()
            .surface(window)
            .is_ok_and(|w| w.floats.iter().any(|f| f.id == id))
        {
            self.perform(
                Command::Place {
                    id,
                    window: window.into(),
                    target: None,
                    zone: Zone::Stack,
                    drag: false,
                },
                cx,
            )
        } else {
            self.perform(
                Command::Float {
                    id,
                    frame: Rect {
                        x: 0.14,
                        y: 0.12,
                        w: 0.56,
                        h: 0.58,
                    },
                    drag: false,
                },
                cx,
            )
        }
    }

    fn divider_for(&self, window: &str, panel: &str) -> Option<usize> {
        let root = self.layout().surface(window).ok()?.root.as_ref()?;
        let scene = self.projection(window).ok()?;
        // Resize mode indexes enabled dividers in parent-first order.
        scene
            .dividers
            .iter()
            .filter(|d| d.enabled)
            .enumerate()
            .filter(|(_, d)| root.at(&d.path).is_some_and(|node| node.contains(panel)))
            .map(|(index, _)| index)
            .last()
    }

    fn invoke(&mut self, window: &str, panel: &str, action: Action, cx: &mut Context<Self>) {
        self.menu = None;
        self.menu_index = 0;
        let id = panel.to_owned();
        let mut open = |menu| self.menu = Some((window.into(), menu));
        match action {
            Action::Undo => self.perform(Edit::Undo, cx),
            Action::Redo => self.perform(Edit::Redo, cx),
            Action::Gather => self.perform(Command::Gather, cx),
            Action::Keys => open(Menu::Keys(None)),
            Action::PreviousPane | Action::NextPane => {
                self.cycle_panes(panel, action == Action::PreviousPane, cx)
            }
            _ if id.is_empty() => open(Menu::Layout),
            Action::Previous | Action::Next => {
                self.cycle(window, panel, action == Action::Previous, cx)
            }
            Action::Menu => open(Menu::Panel(id)),
            Action::SplitRight | Action::SplitBelow => self.perform(
                Command::Split {
                    id,
                    axis: if action == Action::SplitRight {
                        dex_panels::Axis::X
                    } else {
                        dex_panels::Axis::Y
                    },
                },
                cx,
            ),
            Action::Clone => self.perform(Command::Clone { id }, cx),
            Action::CloseCopy => self.perform(Command::CloseCopy { id }, cx),
            Action::ToggleGroup => {
                if let Some(command) = self.group_action(panel) {
                    self.perform(command, cx);
                }
            }
            Action::Extract => self.extract(id, None, cx),
            Action::Float => self.float_or_dock(window, id, cx),
            Action::Move => {
                if !self.policy(&id).movable {
                    self.refusal(Error::Locked, cx)
                } else if self.placements(&id).is_empty() {
                    self.refusal(Error::Target, cx)
                } else {
                    self.menu = Some((
                        window.into(),
                        Menu::Move {
                            panel: id,
                            index: 0,
                            zone: Zone::Stack,
                        },
                    ))
                }
            }
            Action::Resize => {
                if self
                    .layout()
                    .surface(window)
                    .is_ok_and(|w| w.floats.iter().any(|f| f.id == id))
                {
                    if self.policy(&id).resize {
                        self.menu = Some((window.into(), Menu::Frame(id)))
                    } else {
                        self.refusal(Error::ResizeDisabled, cx)
                    }
                } else if let Some(index) = self.divider_for(window, panel) {
                    self.menu = Some((window.into(), Menu::Resize(index)))
                } else {
                    self.refusal(Error::ResizeDisabled, cx)
                }
            }
        }
        cx.notify()
    }
    fn record(
        &mut self,
        window: &str,
        action: Action,
        event: &KeyDownEvent,
        cx: &mut Context<Self>,
    ) {
        let mut keys = self.keys().clone();
        let value = match event.keystroke.key.as_str() {
            "delete" | "backspace" => String::new(),
            _ => chord(&event.keystroke),
        };
        keys.insert(action.id().into(), value);
        if self.set_keys(keys, cx).is_ok() {
            self.menu = Some((window.into(), Menu::Keys(None)))
        } else {
            self.notify(
                "Choose an unused shortcut with a modifier other than Shift.",
                cx,
            )
        }
    }

    fn frame_by_key(&mut self, window: &str, id: &str, key: &str, cx: &mut Context<Self>) -> bool {
        let Ok(scene) = self.projection(window) else {
            return false;
        };
        let Some(g) = scene.groups.iter().find(|g| g.active == id && g.floating) else {
            return false;
        };
        let delta = match key {
            "left" => Position { x: -16., y: 0. },
            "right" => Position { x: 16., y: 0. },
            "up" => Position { x: 0., y: -16. },
            "down" => Position { x: 0., y: 16. },
            _ => return false,
        };
        let handle = pointer::Handle::Frame {
            id: id.into(),
            rect: g.rect,
            size: true,
        };
        if let Some(cmd) = self.adjust(window, &handle, delta) {
            self.perform(cmd, cx);
            self.menu = Some((window.into(), Menu::Frame(id.into())));
        }
        true
    }
    fn adjust_by_key(
        &mut self,
        window: &str,
        index: usize,
        key: &str,
        cx: &mut Context<Self>,
    ) -> bool {
        let Ok(p) = self.projection(window) else {
            return false;
        };
        let dividers = p.dividers.iter().filter(|d| d.enabled).collect::<Vec<_>>();
        let Some(d) = dividers.get(index) else {
            self.menu = None;
            return false;
        };
        if key == "tab" {
            self.menu = Some((
                window.to_owned(),
                Menu::Resize((index + 1) % dividers.len()),
            ));
        } else {
            let ratio = match key {
                "left" | "up" => d.aligned_ratio(-16., &d.guides(&p.dividers)),
                "right" | "down" => d.aligned_ratio(16., &d.guides(&p.dividers)),
                "enter" => 0.5,
                _ => return false,
            };
            self.perform(
                Command::Resize {
                    window: window.into(),
                    path: d.path.clone(),
                    ratio,
                },
                cx,
            );
            self.menu = Some((window.into(), Menu::Resize(index)))
        }
        cx.notify();
        true
    }
    fn move_by_key(
        &mut self,
        window: &str,
        panel: String,
        index: usize,
        zone: Zone,
        event: &KeyDownEvent,
        cx: &mut Context<Self>,
    ) -> bool {
        let mut i = index;
        let next = match event.keystroke.key.as_str() {
            "enter" => {
                self.request(window, Request::Confirm, cx);
                return true;
            }
            "left" => Zone::Left,
            "right" => Zone::Right,
            "up" => Zone::Top,
            "down" => Zone::Bottom,
            "space" => Zone::Stack,
            "tab" => {
                let len = self.placements(&panel).len().max(1);
                i = (i + if event.keystroke.modifiers.shift {
                    len - 1
                } else {
                    1
                }) % len;
                zone
            }
            _ => return false,
        };
        self.request(
            window,
            Request::Open(Menu::Move {
                panel,
                index: i,
                zone: next,
            }),
            cx,
        );
        true
    }
    pub(super) fn group_action(&self, id: &str) -> Option<Command> {
        let window = &self.layout().owner(id).ok()?.id;
        let scene = self.projection(window).ok()?;
        let group = scene
            .groups
            .iter()
            .find(|g| g.tabs.iter().any(|tab| tab == id))?;
        if group.collapsed.is_some() {
            Some(Command::Expand {
                id: id.into(),
                select: false,
            })
        } else {
            group
                .collapsible
                .then(|| Command::Collapse { id: id.into() })
        }
    }

    pub(super) fn allows_view_action(&self, action: Action, id: &str) -> bool {
        let allowed = match action {
            Action::SplitRight | Action::SplitBelow => {
                self.store.policy(id).is_some_and(|p| p.split)
            }
            Action::Clone => self.store.policy(id).is_some_and(|p| p.clone_tab),
            Action::CloseCopy => return self.layout().copies.contains_key(id),
            Action::ToggleGroup => return self.group_action(id).is_some(),
            _ => return true,
        };
        allowed
            && self
                .layout()
                .owner(id)
                .is_ok_and(|w| !w.floats.iter().any(|f| f.id == id))
    }

    pub(super) fn key(
        &mut self,
        window: &str,
        event: &KeyDownEvent,
        cx: &mut Context<Self>,
    ) -> bool {
        let k = &event.keystroke;
        if k.key == "escape" {
            if self.preview(window).is_some() || self.hover.is_some() {
                self.clear_preview();
                cx.notify();
                return true;
            }
            if matches!(&self.menu, Some((origin, Menu::Keys(Some(_)))) if origin == window) {
                self.menu = Some((window.into(), Menu::Keys(None)));
                self.message = None;
                cx.notify();
                return true;
            }
            if self.gesture.take().is_none() && self.menu.take().is_none() {
                if let Some(w) = self.hosts.get_mut(window)
                    && w.zoom
                {
                    w.zoom = false
                } else {
                    return false;
                }
            }
            self.message = None;
            cx.notify();
            return true;
        }
        let mut source = None;
        if let Some((origin, menu)) = self.menu.clone()
            && origin == window
        {
            match menu {
                Menu::Keys(Some(a)) => {
                    self.record(window, a, event, cx);
                    return true;
                }
                Menu::Move { panel, index, zone } => {
                    return self.move_by_key(window, panel, index, zone, event, cx);
                }
                Menu::Frame(id) => return self.frame_by_key(window, &id, &k.key, cx),
                Menu::Resize(index) => return self.adjust_by_key(window, index, &k.key, cx),
                _ => {
                    if self.navigate_menu(window, &menu, event, cx) {
                        return true;
                    }
                    if let Menu::Panel(panel) | Menu::Rules(panel) = menu {
                        source = Some(panel)
                    }
                }
            }
        }
        if event.prefer_character_input || event.is_held {
            return false;
        }
        let binding = chord(k);
        let Some(a) = ACTIONS
            .into_iter()
            .find(|a| self.options.keys.get(a.id()) == Some(&binding))
        else {
            return false;
        };
        if a == Action::ToggleGroup
            && let Some(id) = self.preview(window)
        {
            self.perform(
                Command::Expand {
                    id: id.into(),
                    select: true,
                },
                cx,
            );
            return true;
        }
        let id = source.unwrap_or_else(|| self.active(window));
        if !self.allows_view_action(a, &id) {
            return false;
        }
        self.invoke(window, &id, a, cx);
        true
    }
}
