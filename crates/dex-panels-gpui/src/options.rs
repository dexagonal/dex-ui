use crate::Panels;
use dex_panels::{Layout, Rect};
use gpui::{AnyElement, App, Keystroke, Window};
use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

/// Logical colours are 24-bit RGB. Sizes use device-independent pixels.
#[derive(Clone, Copy, Debug)]
pub struct Theme {
    pub canvas: u32,
    pub surface: u32,
    pub ink: u32,
    pub muted: u32,
    pub line: u32,
    pub selection: u32,
    pub accent: u32,
    pub warning: u32,
    pub radius: f32,
    pub gap: f64,
}

impl Theme {
    pub const LIGHT: Self = Self {
        canvas: 0xeff0f6,
        surface: 0xffffff,
        ink: 0x202337,
        muted: 0x666d83,
        line: 0xdfe2ec,
        selection: 0xeeeaff,
        accent: 0x604ce4,
        warning: 0xb62b44,
        radius: 12.,
        gap: 12.,
    };
    pub const DARK: Self = Self {
        canvas: 0x11131d,
        surface: 0x1c1e2b,
        ink: 0xf1f1fc,
        muted: 0xa7aec7,
        line: 0x35384e,
        selection: 0x37314f,
        accent: 0xb7aaff,
        warning: 0xff91ab,
        radius: 12.,
        gap: 12.,
    };
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Action {
    Previous,
    Next,
    PreviousPane,
    NextPane,
    Move,
    Resize,
    SplitRight,
    SplitBelow,
    Clone,
    CloseCopy,
    ToggleGroup,
    Float,
    Extract,
    Gather,
    Undo,
    Redo,
    Menu,
    Keys,
}
pub const ACTIONS: [Action; 18] = [
    Action::Previous,
    Action::Next,
    Action::PreviousPane,
    Action::NextPane,
    Action::Move,
    Action::Resize,
    Action::SplitRight,
    Action::SplitBelow,
    Action::Clone,
    Action::CloseCopy,
    Action::ToggleGroup,
    Action::Float,
    Action::Extract,
    Action::Gather,
    Action::Undo,
    Action::Redo,
    Action::Menu,
    Action::Keys,
];

impl Action {
    pub fn label(self) -> &'static str {
        match self {
            Self::Previous => "Previous panel",
            Self::Next => "Next panel",
            Self::PreviousPane => "Previous pane",
            Self::NextPane => "Next pane",
            Self::Move => "Move panel",
            Self::Resize => "Resize panels",
            Self::SplitRight => "Split right",
            Self::SplitBelow => "Split below",
            Self::Clone => "Clone as tab",
            Self::CloseCopy => "Close copy",
            Self::ToggleGroup => "Collapse or expand group",
            Self::Float => "Float or dock",
            Self::Extract => "Open in new window",
            Self::Gather => "Gather windows",
            Self::Undo => "Undo layout",
            Self::Redo => "Redo layout",
            Self::Menu => "Panel menu",
            Self::Keys => "Keyboard shortcuts",
        }
    }
    pub fn id(self) -> &'static str {
        match self {
            Self::Previous => "previous",
            Self::Next => "next",
            Self::PreviousPane => "previousPane",
            Self::NextPane => "nextPane",
            Self::Move => "move",
            Self::Resize => "resize",
            Self::SplitRight => "splitRight",
            Self::SplitBelow => "splitBelow",
            Self::Clone => "clone",
            Self::CloseCopy => "closeCopy",
            Self::ToggleGroup => "toggleGroup",
            Self::Float => "floating",
            Self::Extract => "extract",
            Self::Gather => "gather",
            Self::Undo => "undo",
            Self::Redo => "redo",
            Self::Menu => "menu",
            Self::Keys => "keys",
        }
    }
}
pub type Keymap = BTreeMap<String, String>;
pub fn default_shortcuts() -> Keymap {
    ACTIONS
        .into_iter()
        .zip([
            "left", "right", "up", "down", "m", "r", "l", "d", "c", "x", "h", "f", "w", "g", "z",
            "y", "p", "k",
        ])
        .map(|(action, key)| (action.id().to_owned(), format!("alt-shift-{key}")))
        .collect()
}
pub(crate) fn chord(key: &Keystroke) -> String {
    let m = key.modifiers;
    let mut keys = vec![];
    if m.control {
        keys.push("ctrl")
    }
    if m.alt {
        keys.push("alt")
    }
    if m.shift {
        keys.push("shift")
    }
    if m.platform {
        keys.push("cmd")
    }
    let value = key.key.to_lowercase();
    keys.push(&value);
    keys.join("-")
}
pub fn valid_shortcuts(keys: &Keymap) -> bool {
    let mut used = std::collections::BTreeSet::new();
    ACTIONS.iter().all(|a| {
        let Some(k) = keys.get(a.id()) else {
            return false;
        };
        if k.is_empty() {
            return true;
        }
        let Ok(parsed) = Keystroke::parse_with_os(k, gpui::OperatingSystem::Unknown) else {
            return false;
        };
        // GPUI can parse a modifier as the last key. Dex handles Escape before dispatch.
        if matches!(
            parsed.key.as_str(),
            "" | "control" | "shift" | "alt" | "platform" | "function" | "escape"
        ) {
            return false;
        }
        let m = parsed.modifiers;
        (m.control || m.alt || m.platform) && chord(&parsed) == *k && used.insert(k)
    })
}

/// The content factory owns panel state. It may return a clone of a long-lived GPUI entity.
pub struct PanelFrame {
    /// Unique instance. Use this key for local view state.
    pub id: String,
    /// Registered panel supplying this view's content and policy.
    pub source: String,
    pub window: String,
    pub body: Rect,
    pub theme: Theme,
    pub style: crate::PanelStyle,
    pub dark: bool,
}
pub type Content = Rc<dyn Fn(PanelFrame, &mut Window, &mut App) -> AnyElement>;
pub type Translate = Rc<dyn Fn(&str) -> String>;
pub type OnChange = Rc<dyn Fn(&Panels)>;

pub struct Options {
    pub title: String,
    pub titles: BTreeMap<String, String>,
    /// Optional icon glyphs keyed by source panel ID.
    pub icons: BTreeMap<String, String>,
    pub content: Content,
    pub appearance: crate::Appearance,
    pub appearances: Vec<(String, crate::Appearance)>,
    pub presets: Vec<(String, Layout)>,
    pub light: Theme,
    pub dark: Theme,
    pub use_dark: bool,
    pub keys: Keymap,
    pub allow_windows: bool,
    /// Allow a pointer release outside all hosts to open a new window.
    pub allow_tear_off: bool,
    /// Per-panel opt-outs. Manual extraction and transfers stay independent.
    pub tear_off_disabled: BTreeSet<String>,
    /// Only expose the rules editor to users who own these policies.
    pub edit_policies: bool,
    pub translate: Translate,
    pub on_change: OnChange,
    pub initial_size: (f32, f32),
}
impl Options {
    pub fn new(
        title: impl Into<String>,
        titles: BTreeMap<String, String>,
        content: Content,
    ) -> Self {
        Self {
            title: title.into(),
            titles,
            icons: BTreeMap::new(),
            content,
            appearance: Default::default(),
            appearances: vec![],
            presets: vec![],
            light: Theme::LIGHT,
            dark: Theme::DARK,
            use_dark: false,
            keys: default_shortcuts(),
            allow_windows: true,
            allow_tear_off: true,
            tear_off_disabled: BTreeSet::new(),
            edit_policies: false,
            translate: Rc::new(str::to_owned),
            on_change: Rc::new(|_| {}),
            initial_size: (1280., 804.),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcut_requires_a_key_that_can_reach_an_action() {
        let mut keys = default_shortcuts();
        for binding in ["alt-shift", "ctrl-alt", "cmd-escape", "alt-"] {
            keys.insert("move".into(), binding.into());
            assert!(!valid_shortcuts(&keys), "{binding}");
        }
        for binding in ["ctrl--", "ctrl-shift-space", ""] {
            keys.insert("move".into(), binding.into());
            assert!(valid_shortcuts(&keys), "{binding}");
        }
    }
}
