use dex_panels::{Axis, Catalog, Layout, Node, Policy};
use dex_panels_gpui::{Keymap, Panels, default_shortcuts, valid_shortcuts};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::collections::BTreeMap;
use std::path::PathBuf;

pub const PANELS: [(&str, &str); 5] = [
    ("library", "Library"),
    ("scope", "Scope"),
    ("spectrum", "Spectrum"),
    ("notes", "Notes"),
    ("controls", "Controls"),
];
pub const TITLE: &str = "Dex Panels · Signal lab";
pub const NAMES: [&str; 6] = [
    "Violet tide",
    "Soft pulse",
    "Copper wire",
    "Glass bell",
    "Deep current",
    "Night train",
];
pub const KNOBS: [(&str, f32, f32, f32, &str); 4] = [
    ("Frequency", 100., 700., 5., " Hz"),
    ("Overtones", 0., 100., 1., "%"),
    ("Phase", 0., 360., 1., "°"),
    ("Gain", 10., 100., 1., "%"),
];
const VALUES: [[f32; 4]; 6] = [
    [320., 72., 36., 86.],
    [180., 27., 100., 72.],
    [440., 92., 260., 82.],
    [580., 50., 310., 80.],
    [140., 87., 117., 93.],
    [260., 56., 205., 95.],
];

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Signal {
    pub index: usize,
    pub params: [f32; 4],
}
impl Signal {
    pub fn preset(index: usize) -> Self {
        Self {
            index,
            params: VALUES[index],
        }
    }
    pub fn valid(&self) -> bool {
        self.index < NAMES.len()
            && self
                .params
                .iter()
                .zip(KNOBS)
                .all(|(v, (_, min, max, _, _))| (min..=max).contains(v))
    }
    pub fn label(self) -> &'static str {
        if self.params == VALUES[self.index] {
            NAMES[self.index]
        } else {
            "Custom"
        }
    }
    pub fn pitch(self) -> String {
        format!("{:.0} Hz", self.params[0])
    }
    pub fn tint(self, dark: bool) -> u32 {
        if dark {
            [0xb6abff, 0x71d7c6, 0xffaf73, 0x88baff, 0xd78de9, 0xff91b7][self.index]
        } else {
            [0x654ce4, 0x049c92, 0xdf752c, 0x367edb, 0xa043ce, 0xd74070][self.index]
        }
    }
    pub fn levels(self) -> [f32; 6] {
        let blend = self.params[1] * 0.01;
        [
            0.59,
            blend * 0.27,
            blend * 0.15,
            blend * 0.09,
            blend * 0.05,
            blend * 0.03,
        ]
        .map(|n| n * self.params[3] * 0.01)
    }
    pub fn sample(self) -> impl Fn(f32, f32) -> f32 {
        let amps = self.levels();
        let phase = self.params[2].to_radians();
        let speed = self.params[0] * std::f32::consts::TAU / 100.;
        move |time, shift| {
            let x = time * speed;
            let mut value = amps[0] * x.sin();
            for (i, v) in amps.iter().enumerate().skip(1) {
                value += v * (x * (i + 1) as f32 + phase + shift).sin()
            }
            value
        }
    }
}

pub fn titles() -> BTreeMap<String, String> {
    PANELS
        .into_iter()
        .map(|(id, name)| (id.into(), name.into()))
        .collect()
}
pub fn catalog() -> Catalog {
    PANELS
        .into_iter()
        .map(|(id, _)| {
            let (min_width, min_height) = match id {
                "library" => (196., 120.),
                "controls" => (208., 120.),
                "scope" => (240., 184.),
                "spectrum" => (168., 152.),
                _ => (168., 120.),
            };
            (
                id.to_owned(),
                Policy {
                    split: true,
                    clone_tab: true,
                    min_width,
                    min_height,
                    ..Default::default()
                },
            )
        })
        .collect()
}
pub fn studio() -> Layout {
    serde_json::from_str(include_str!("../../../fixtures/studio.json")).expect("studio.json")
}
pub fn presets() -> Vec<(String, Layout)> {
    let row = |a: Node, b: Node| Node::Split {
        first: Box::new(a),
        second: Box::new(b),
        axis: Axis::X,
        ratio: 0.5,
        link: Some("columns".into()),
        collapsed: None,
    };
    let grid = Node::split(
        Axis::Y,
        0.5,
        row(Node::stack("library"), Node::stack("scope")),
        row(
            Node::stack("controls"),
            Node::Stack {
                tabs: vec!["spectrum".into(), "notes".into()],
                active: "spectrum".into(),
            },
        ),
    );
    let stack = Node::Stack {
        tabs: ["scope", "library", "spectrum", "controls", "notes"]
            .into_iter()
            .map(str::to_owned)
            .collect(),
        active: "scope".into(),
    };
    vec![
        ("Studio".into(), studio()),
        ("Grid".into(), Layout::new(grid, "scope")),
        ("Stack".into(), Layout::new(stack, "scope")),
    ]
}

#[derive(Serialize, Deserialize)]
pub struct Arrangement {
    pub layout: Layout,
    pub policies: Catalog,
    #[serde(default)]
    pub tear_off_disabled: std::collections::BTreeSet<String>,
    pub keys: Keymap,
    pub dark: bool,
}
impl Default for Arrangement {
    fn default() -> Self {
        Self {
            layout: studio(),
            policies: catalog(),
            tear_off_disabled: Default::default(),
            keys: default_shortcuts(),
            dark: false,
        }
    }
}

#[derive(Clone)]
pub struct Storage(pub Option<PathBuf>);
impl Storage {
    pub fn local() -> Self {
        let home = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from);
        let folder = if cfg!(target_os = "macos") {
            home.map(|p| p.join("Library/Application Support"))
        } else if cfg!(target_os = "windows") {
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        } else {
            std::env::var_os("XDG_CONFIG_HOME")
                .map(PathBuf::from)
                .or_else(|| home.map(|p| p.join(".config")))
        };
        Self(folder.map(|p| p.join("Dex UI/Signal Lab")))
    }
    pub fn read<T: DeserializeOwned>(&self, file: &str) -> Option<T> {
        let path = self.0.as_ref()?.join(file);
        if path.metadata().ok()?.len() > 4 * 1024 * 1024 {
            return None;
        }
        serde_json::from_slice(&std::fs::read(path).ok()?).ok()
    }
    pub fn arrangement(&self) -> Arrangement {
        self.read::<Arrangement>("layout.json")
            .filter(|a| {
                a.policies.keys().eq(catalog().keys())
                    && a.layout.validate(&a.policies).is_ok()
                    && valid_shortcuts(&a.keys)
            })
            .unwrap_or_default()
    }
    pub fn save<T: Serialize>(&self, file: &str, value: &T) {
        let Some(dir) = self.0.as_ref() else { return };
        let Ok(bytes) = serde_json::to_vec(value) else {
            return;
        };
        let temp = dir.join(format!("{file}.{}.tmp", std::process::id()));
        if let Err(e) = std::fs::create_dir_all(dir)
            .and_then(|_| std::fs::write(&temp, bytes))
            .and_then(|_| std::fs::rename(temp, dir.join(file)))
        {
            eprintln!("Signal lab could not save {file}. {e}");
        }
    }
    pub fn remember(&self, b: &Panels) {
        self.save(
            "layout.json",
            &Arrangement {
                layout: b.layout().clone(),
                policies: b.catalog().clone(),
                tear_off_disabled: b.tear_off_disabled().clone(),
                keys: b.keys().clone(),
                dark: b.dark(),
            },
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_layout_and_signal_is_usable() {
        assert!(valid_shortcuts(&default_shortcuts()));
        for (_, l) in presets() {
            l.validate(&catalog()).unwrap()
        }
        for i in 0..6 {
            let signal = Signal::preset(i);
            assert!(signal.valid());
            for j in 0..100 {
                assert!(signal.sample()(j as f32 / 100., 0.).abs() < 1.1)
            }
        }
        let mut bad = Signal::preset(0);
        bad.index = usize::MAX;
        assert!(!bad.valid());
    }
}
