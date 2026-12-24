use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const MAIN: &str = "main";
pub type Catalog = BTreeMap<String, Policy>;
pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Copy, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Error {
    Version,
    Invalid,
    Duplicate,
    Missing,
    UnknownPanel,
    UnknownWindow,
    Target,
    Locked,
    DragDisabled,
    ResizeDisabled,
    TransferDisabled,
    FloatDisabled,
    SplitDisabled,
    CloneDisabled,
    Stale,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Policy {
    pub min_width: f64,
    pub min_height: f64,
    #[serde(rename = "move")]
    pub movable: bool,
    pub drag: bool,
    pub transfer: bool,
    pub float: bool,
    pub resize: bool,
    /// Create a second view in a new pane.
    pub split: bool,
    /// Create a second view as a tab. Serialized as `clone`.
    #[serde(rename = "clone")]
    pub clone_tab: bool,
}
impl Default for Policy {
    fn default() -> Self {
        Self {
            min_width: 168.,
            min_height: 120.,
            movable: true,
            drag: true,
            transfer: true,
            float: true,
            resize: true,
            split: false,
            clone_tab: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    pub version: u8,
    pub focus: String,
    pub windows: Vec<Surface>,
    /// Only extra views are recorded. The source always names a registered panel.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub copies: BTreeMap<String, PanelCopy>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CopyKind {
    Split,
    Clone,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PanelCopy {
    pub source: String,
    pub kind: CopyKind,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Surface {
    pub id: String,
    pub root: Option<Node>,
    pub floats: Vec<Floating>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Floating {
    pub id: String,
    pub frame: Rect,
}
#[derive(Clone, Debug, PartialEq, Copy, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Clone, Debug, PartialEq, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Axis {
    X,
    Y,
}

#[derive(Clone, Debug, PartialEq, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    First,
    Second,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Node {
    Stack {
        tabs: Vec<String>,
        active: String,
    },
    Split {
        axis: Axis,
        ratio: f64,
        first: Box<Node>,
        second: Box<Node>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        link: Option<String>,
        /// A collapsed stack keeps its original ratio in the split.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        collapsed: Option<Side>,
    },
}

#[derive(Copy, Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Zone {
    Before,
    After,
    Stack,
    Left,
    Right,
    Top,
    Bottom,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Command {
    Collapse {
        id: String,
    },
    Expand {
        id: String,
        #[serde(default)]
        select: bool,
    },
    Split {
        id: String,
        axis: Axis,
    },
    Clone {
        id: String,
    },
    CloseCopy {
        id: String,
    },
    Focus {
        id: String,
    },
    Place {
        id: String,
        window: String,
        target: Option<String>,
        zone: Zone,
        #[serde(default)]
        drag: bool,
    },
    Float {
        id: String,
        frame: Rect,
        #[serde(default)]
        drag: bool,
    },
    Frame {
        id: String,
        frame: Rect,
        #[serde(default)]
        drag: bool,
    },
    Extract {
        id: String,
        window: String,
    },
    Resize {
        window: String,
        path: String,
        ratio: f64,
    },
    Gather,
    Recover {
        window: String,
    },
    Restore {
        layout: Layout,
    },
}

impl Node {
    pub fn stack(id: &str) -> Self {
        Self::Stack {
            tabs: vec![id.to_owned()],
            active: id.to_owned(),
        }
    }

    pub fn split(axis: Axis, ratio: f64, first: Self, second: Self) -> Self {
        Self::Split {
            axis,
            ratio,
            first: Box::new(first),
            second: Box::new(second),
            link: None,
            collapsed: None,
        }
    }

    pub fn contains(&self, id: &str) -> bool {
        match self {
            Self::Stack { tabs, .. } => tabs.iter().any(|t| t == id),
            Self::Split { first, second, .. } => first.contains(id) || second.contains(id),
        }
    }

    pub fn collect<'a>(&'a self, ids: &mut Vec<&'a str>) {
        match self {
            Self::Stack { tabs, .. } => ids.extend(tabs.iter().map(String::as_str)),
            Self::Split { first, second, .. } => {
                first.collect(ids);
                second.collect(ids);
            }
        }
    }

    pub fn active(&self, id: &str) -> bool {
        match self {
            Self::Stack { active, .. } => active == id,
            Self::Split { first, second, .. } => first.active(id) || second.active(id),
        }
    }

    pub fn at(&self, path: &str) -> Option<&Self> {
        let mut node = self;
        for branch in path.bytes() {
            let Self::Split { first, second, .. } = node else {
                return None;
            };
            node = match branch {
                b'0' => first,
                b'1' => second,
                _ => return None,
            };
        }
        Some(node)
    }
}

impl Surface {
    pub fn panels(&self) -> Vec<&str> {
        let mut ids = Vec::new();
        if let Some(root) = &self.root {
            root.collect(&mut ids);
        }
        ids.extend(self.floats.iter().map(|f| f.id.as_str()));
        ids
    }

    pub fn contains(&self, id: &str) -> bool {
        self.root.as_ref().is_some_and(|n| n.contains(id)) || self.floats.iter().any(|f| f.id == id)
    }
}
impl Layout {
    pub fn new(root: Node, focus: &str) -> Self {
        Self {
            version: 1,
            focus: focus.to_owned(),
            copies: BTreeMap::new(),
            windows: vec![Surface {
                id: MAIN.to_owned(),
                root: Some(root),
                floats: vec![],
            }],
        }
    }

    pub fn surface(&self, window: &str) -> Result<&Surface> {
        self.windows
            .iter()
            .find(|w| w.id == window)
            .ok_or(Error::UnknownWindow)
    }

    pub fn owner(&self, id: &str) -> Result<&Surface> {
        self.windows
            .iter()
            .find(|w| w.contains(id))
            .ok_or(Error::UnknownPanel)
    }
}
