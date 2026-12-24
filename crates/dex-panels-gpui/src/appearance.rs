use super::{Panels, Theme};
use dex_panels::{Group, Rect};
use gpui::{AnyElement, App, Window};
use std::{collections::BTreeMap, rc::Rc};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum MaterialKind {
    #[default]
    Solid,
    Translucent,
    Glass,
    Acrylic,
    Custom,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Material {
    pub kind: MaterialKind,
    pub tint: Option<u32>,
    pub opacity: Option<f32>,
    pub blur: Option<f32>,
    pub saturation: Option<f32>,
    pub highlight: Option<f32>,
}

fn finite(value: f32, fallback: f32, max: f32) -> f32 {
    if value.is_finite() {
        value.clamp(0., max)
    } else {
        fallback
    }
}
impl Material {
    pub fn alpha(self) -> f32 {
        let opacity = match self.kind {
            MaterialKind::Solid => return 1.,
            MaterialKind::Glass => 0.6,
            MaterialKind::Acrylic => 0.78,
            MaterialKind::Translucent => 0.72,
            MaterialKind::Custom => 1.,
        };
        finite(self.opacity.unwrap_or(opacity), opacity, 1.)
    }
    pub fn frosted(self) -> bool {
        matches!(self.kind, MaterialKind::Glass | MaterialKind::Acrylic)
    }
    pub fn blur_radius(self) -> f32 {
        if !self.frosted() {
            return 0.;
        }
        finite(
            self.blur.unwrap_or(if self.kind == MaterialKind::Acrylic {
                28.
            } else {
                14.
            }),
            14.,
            64.,
        )
    }
    pub fn saturation_factor(self) -> f32 {
        if self.frosted() {
            finite(self.saturation.unwrap_or(1.3), 1.3, 4.)
        } else {
            1.
        }
    }
    pub fn sheen(self) -> f32 {
        finite(
            self.highlight
                .unwrap_or(if self.frosted() { 0.16 } else { 0. }),
            0.,
            1.,
        )
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum HeaderPosition {
    #[default]
    Top,
    Bottom,
    Hidden,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TabStyle {
    Plain,
    Pill,
    #[default]
    Underline,
    Boxed,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum DragSource {
    #[default]
    All,
    Title,
    Tabs,
    Handle,
}
impl DragSource {
    pub(crate) fn tabs(self) -> bool {
        matches!(self, Self::All | Self::Tabs)
    }
    pub(crate) fn title(self) -> bool {
        matches!(self, Self::All | Self::Title)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Grip {
    #[default]
    Left,
    Right,
    Hidden,
}

/// The rule between the tab bar and panel content, independent of the frame and active tab.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct HeaderSeparator {
    pub visible: bool,
    /// Overrides the theme's line colour (24-bit RGB).
    pub color: Option<u32>,
    /// Logical pixels, clamped to 0..=16.
    pub thickness: f32,
}

impl Default for HeaderSeparator {
    fn default() -> Self {
        Self {
            visible: true,
            color: None,
            thickness: 1.,
        }
    }
}
impl HeaderSeparator {
    pub(super) fn extent(self) -> f32 {
        if self.visible {
            finite(self.thickness, 1., 16.)
        } else {
            0.
        }
    }
}

#[derive(Clone, Debug)]
pub struct Header {
    pub position: HeaderPosition,
    pub separator: HeaderSeparator,
    pub height: f32,
    pub padding: f32,
    pub font: Option<String>,
    pub size: f32,
    pub weight: f32,
    pub color: Option<u32>,
    pub background: Option<u32>,
    pub tab_style: TabStyle,
    pub tab_padding: f32,
    pub tab_gap: f32,
    pub selection: Option<u32>,
    pub inactive: Option<u32>,
    pub grip: Grip,
    pub drag: DragSource,
}
impl Default for Header {
    fn default() -> Self {
        Self {
            position: HeaderPosition::Top,
            separator: HeaderSeparator::default(),
            height: 40.,
            padding: 5.,
            font: None,
            size: 13.,
            weight: 600.,
            color: None,
            background: None,
            tab_style: TabStyle::Underline,
            tab_padding: 7.,
            tab_gap: 0.,
            selection: None,
            inactive: None,
            grip: Grip::Left,
            drag: DragSource::All,
        }
    }
}
#[derive(Clone, Debug)]
pub struct Border {
    pub width: f32,
    pub color: Option<u32>,
    pub glow: f32,
    pub glow_color: Option<u32>,
    pub inner_glow: f32,
    pub shadow: Option<gpui::BoxShadow>,
    pub focus_glow: Option<f32>,
    pub hover_glow: Option<f32>,
    pub drag_glow: Option<f32>,
}
impl Default for Border {
    fn default() -> Self {
        Self {
            width: 1.,
            color: None,
            glow: 0.,
            glow_color: None,
            inner_glow: 0.,
            shadow: None,
            focus_glow: None,
            hover_glow: None,
            drag_glow: None,
        }
    }
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum CollapsedTabs {
    #[default]
    Both,
    Icons,
    Labels,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StripAction {
    Expand,
    Overlay,
    None,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PanelCollapse {
    pub tabs: CollapsedTabs,
    pub click: StripAction,
    pub hover: StripAction,
    pub hover_delay_ms: u64,
}
impl Default for PanelCollapse {
    fn default() -> Self {
        Self {
            tabs: CollapsedTabs::Both,
            click: StripAction::Expand,
            hover: StripAction::None,
            hover_delay_ms: 300,
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct PanelStyle {
    pub header: Header,
    pub collapse: PanelCollapse,
    pub material: Material,
    pub border: Border,
    pub shape: crate::Shape,
}
impl PanelStyle {
    pub fn header_height(&self) -> f64 {
        if self.header.position == HeaderPosition::Hidden {
            0.
        } else {
            finite(self.header.height, 40., 144.)
                .max(28. + self.header.separator.extent())
                .into()
        }
    }
    pub(crate) fn normalise(&mut self) {
        let h = &mut self.header;
        h.padding = finite(h.padding, 5., 80.);
        h.tab_padding = finite(h.tab_padding, 7., 60.);
        h.tab_gap = finite(h.tab_gap, 0., 50.);
        h.size = finite(h.size, 13., 56.).max(8.);
        h.weight = finite(h.weight, 600., 1000.).max(1.);
        let b = &mut self.border;
        b.width = finite(b.width, 1., 16.);
        b.glow = finite(b.glow, 0., 96.);
        b.inner_glow = finite(b.inner_glow, 0., 96.);
        for strength in [&mut b.focus_glow, &mut b.hover_glow, &mut b.drag_glow] {
            *strength = strength.map(|v| finite(v, b.glow, 96.))
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Part {
    Header,
    Tab,
    DragHandle,
    Actions,
    Menu,
    Divider,
    DropIndicator,
    Surface,
}
pub struct PartContext<'a> {
    pub part: Part,
    pub id: &'a str,
    pub source: &'a str,
    pub window: &'a str,
    pub theme: Theme,
    pub selected: bool,
    pub label: &'a str,
    pub floating: bool,
    pub compact: bool,
    pub collapsed: Option<dex_panels::Axis>,
}
pub type Component = Rc<dyn Fn(PartContext<'_>, AnyElement) -> AnyElement>;
pub type StyleRule = Rc<dyn Fn(&mut PanelStyle)>;
pub type GroupRule = Rc<dyn Fn(&Group, &mut PanelStyle)>;
pub struct BackgroundContext<'a> {
    pub window: &'a str,
    pub theme: Theme,
    pub bounds: Rect,
    pub motion: bool,
    pub transparency: bool,
    pub seconds: f32,
}
pub type Background = Rc<dyn Fn(BackgroundContext<'_>, &mut Window, &mut App) -> AnyElement>;

#[derive(Clone, Default)]
pub struct Appearance {
    pub defaults: PanelStyle,
    pub workspace: Option<StyleRule>,
    pub group: Option<GroupRule>,
    pub panels: BTreeMap<String, StyleRule>,
    /// Wrap or replace the supplied native visual. The outer interaction element stays intact.
    pub component: Option<Component>,
    pub background: Option<Background>,
    /// Keep a shared background or shader inside the outlines of the docked groups.
    pub clip_background_to_panels: bool,
    /// Custom backgrounds are static at zero. A shader defaults to 24 frames per second.
    /// Both are capped at 60.
    pub fps: u8,
    #[cfg(feature = "shaders")]
    pub shader: Option<crate::Shader>,
    pub reduced_motion: bool,
    pub reduced_transparency: bool,
    pub low_power: bool,
    pub divider_color: Option<u32>,
    pub divider_thickness: Option<f32>,
    pub drop_color: Option<u32>,
    pub drop_radius: Option<f32>,
    pub drop_opacity: Option<f32>,
}
impl Appearance {
    pub(super) fn divider_width(&self) -> f32 {
        finite(self.divider_thickness.unwrap_or(3.), 3., 24.)
    }

    pub(super) fn drop_metrics(&self, theme_radius: f32) -> (f32, f32) {
        let radius = finite(theme_radius, 12., 128.);
        (
            finite(self.drop_radius.unwrap_or(radius), radius, 128.),
            finite(self.drop_opacity.unwrap_or(0.15), 0.15, 1.),
        )
    }

    pub fn resolve(&self, g: &Group, id: &str) -> PanelStyle {
        let mut style = self.defaults.clone();
        if let Some(apply) = &self.workspace {
            apply(&mut style)
        }
        if let Some(apply) = &self.group {
            apply(g, &mut style)
        }
        if let Some(apply) = self.panels.get(id) {
            apply(&mut style)
        }
        if self.reduced_transparency {
            style.material = Material {
                tint: style.material.tint,
                ..Default::default()
            }
        }
        style.normalise();
        style
    }
    pub fn motion(&self) -> bool {
        !self.low_power && !self.reduced_motion
    }
}
impl Panels {
    pub(super) fn style(&self, group: &Group, id: &str) -> PanelStyle {
        self.appearance()
            .resolve(group, self.displayed_layout().source(id))
    }
    pub fn appearance(&self) -> &Appearance {
        &self.options.appearance
    }
    pub fn set_appearance(&mut self, appearance: Appearance, cx: &mut gpui::Context<Self>) {
        self.clear_preview();
        self.gesture = None;
        self.options.appearance = appearance;
        cx.notify();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn header_separator_is_bounded_independently_of_frame_and_tab_style() {
        let mut style = PanelStyle::default();
        let line = style.header.separator;
        assert!(line.visible);
        assert_eq!(line.color, None);
        assert_eq!(line.thickness, 1.);
        style.header.separator.color = Some(0x11aaff);
        style.header.height = 28.;
        for (requested, expected) in [(31., 16.), (-3., 0.), (f32::NAN, 1.), (2.5, 2.5)] {
            style.header.separator.thickness = requested;
            assert_eq!(style.header.separator.extent(), expected);
            assert_eq!(style.header.separator.color, Some(0x11aaff));
            assert_eq!(style.border.width, 1.);
            assert_eq!(style.header_height(), f64::from(28. + expected));
        }
        style.header.separator.visible = false;
        assert_eq!(style.header_height(), 28.);
        assert_eq!(style.header.separator.thickness, 2.5);
    }

    #[test]
    fn drag_geometry_and_opacity_ignore_non_finite_values() {
        let style = Appearance {
            divider_thickness: Some(f32::NAN),
            drop_opacity: Some(f32::INFINITY),
            drop_radius: Some(f32::NAN),
            ..Default::default()
        };
        assert_eq!(style.divider_width(), 3.);
        assert_eq!(style.drop_metrics(19.), (19., 0.15));
        assert_eq!(style.drop_metrics(f32::NAN), (12., 0.15));
    }

    #[test]
    fn collapsed_tabs_allow_distinct_group_and_panel_actions() {
        let group = Group {
            rect: Rect {
                x: 0.,
                y: 0.,
                w: 44.,
                h: 320.,
            },
            tabs: vec!["a".into(), "b".into()],
            active: "a".into(),
            floating: false,
            collapsed: Some(dex_panels::Axis::X),
            collapsible: false,
            overlay: None,
        };
        let mut a = Appearance::default();
        a.defaults.collapse.hover = StripAction::Overlay;
        a.group = Some(Rc::new(|g, s| {
            if g.collapsed == Some(dex_panels::Axis::X) {
                s.collapse.tabs = CollapsedTabs::Icons;
            }
        }));
        a.panels.insert(
            "b".into(),
            Rc::new(|s| s.collapse.click = StripAction::None),
        );
        assert_eq!(a.resolve(&group, "a").collapse.click, StripAction::Expand);
        assert_eq!(
            a.resolve(&group, "b").collapse,
            PanelCollapse {
                tabs: CollapsedTabs::Icons,
                click: StripAction::None,
                hover: StripAction::Overlay,
                hover_delay_ms: 300
            }
        );
    }

    #[test]
    fn styles_are_scoped_and_fallbacks_ignore_invalid_values() {
        let g = Group {
            rect: Rect {
                x: 0.,
                y: 0.,
                w: 100.,
                h: 200.,
            },
            tabs: vec!["a".into(), "b".into()],
            active: "b".into(),
            floating: false,
            collapsed: None,
            collapsible: false,
            overlay: None,
        };
        let mut a = Appearance::default();
        a.defaults.material.kind = MaterialKind::Glass;
        a.workspace = Some(Rc::new(|s| s.material.blur = Some(27.)));
        a.group = Some(Rc::new(|g, s| {
            if g.tabs.len() > 1 {
                s.header.position = HeaderPosition::Bottom
            }
        }));
        a.panels.insert(
            "a".into(),
            Rc::new(|s| {
                s.material.blur = Some(0.);
                s.header.height = f32::NAN;
                s.border.width = -7.;
                s.header.drag = DragSource::Handle;
            }),
        );
        let panel = a.resolve(&g, "a");
        assert_eq!(panel.material.blur_radius(), 0.);
        assert_eq!(panel.header_height(), 40.);
        assert_eq!(panel.border.width, 0.);
        assert!(!panel.header.drag.tabs() && !panel.header.drag.title());
        assert_eq!(panel.header.position, HeaderPosition::Bottom);
        assert_eq!(a.resolve(&g, "b").material.blur_radius(), 27.);
        a.reduced_transparency = true;
        a.low_power = true;
        assert!(!a.motion());
        assert_eq!(a.resolve(&g, "b").material.alpha(), 1.);
        assert_eq!(a.resolve(&g, "b").material.blur_radius(), 0.);
    }
}
