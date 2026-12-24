use dex_panels::{Group, Rect, Viewport};
use gpui::{App, Pixels, Point, Window};

pub const TOP: f64 = 60.;
pub const PAD: f64 = 12.;
use crate::{HeaderPosition, PanelStyle};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Position {
    pub x: f64,
    pub y: f64,
}
impl From<Point<Pixels>> for Position {
    fn from(p: Point<Pixels>) -> Self {
        Self {
            x: f32::from(p.x).into(),
            y: f32::from(p.y).into(),
        }
    }
}
impl std::ops::Sub for Position {
    type Output = Position;
    fn sub(self, other: Position) -> Self {
        Self {
            x: self.x - other.x,
            y: self.y - other.y,
        }
    }
}
impl std::ops::Add for Position {
    type Output = Position;
    fn add(self, other: Position) -> Self {
        Self {
            x: self.x + other.x,
            y: self.y + other.y,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Metrics {
    /// Top-left of the window's content area in logical screen coordinates.
    pub origin: Position,
    /// Vertical offset from the requested GPUI window position to its content.
    pub title_height: f64,
    pub width: f64,
    pub height: f64,
}
impl Metrics {
    pub fn from_window(window: &Window, _cx: &App) -> Self {
        let bounds = window.bounds();
        let size = window.viewport_size();
        let title_height = f32::from(bounds.size.height - size.height).max(0.) as f64;
        let offset = window
            .display(_cx)
            .map(|d| display_offset(d.id()))
            .unwrap_or_default();
        let mut origin = Position::from(bounds.origin) + offset;
        origin.y += title_height;
        // Win32 reports the client origin in WM_MOVE. GPUI restores windows
        // using a frame centered around the client, so the two origins differ
        // by part of the native caption. Never compare a maximized window to
        // its saved normal bounds.
        #[cfg(target_os = "windows")]
        let title_height = match window.window_bounds() {
            gpui::WindowBounds::Windowed(saved) => {
                f32::from(bounds.origin.y - saved.origin.y).max(0.) as f64
            }
            _ => title_height,
        };
        Self {
            origin,
            title_height,
            width: f32::from(size.width).into(),
            height: f32::from(size.height).into(),
        }
    }
    pub fn local(self, screen: Position) -> Position {
        screen - self.origin - Position { x: PAD, y: TOP }
    }
    pub fn viewport(self, gap: f64, zoom: bool) -> Viewport {
        let width = (self.width - 2. * PAD).max(0.);
        let height = (self.height - TOP - PAD).max(0.);
        Viewport {
            width,
            height,
            gap,
            compact: zoom || width < 480. || height < 170.,
        }
    }
    pub(super) fn contains_frame(self, screen: Position) -> bool {
        let p = screen - self.origin;
        p.x >= 0. && p.y >= -self.title_height && p.x < self.width && p.y < self.height
    }
    pub fn contains(self, screen: Position) -> bool {
        let p = screen - self.origin;
        p.x >= 0. && p.y >= 0. && p.x < self.width && p.y < self.height
    }
}
// The AppKit backend expresses both window and display bounds relative
// to the display. Pointer routing uses a single global coordinate space.
#[cfg(target_os = "macos")]
pub(super) fn display_offset(id: gpui::DisplayId) -> Position {
    let origin = core_graphics::display::CGDisplay::new(u64::from(id) as u32)
        .bounds()
        .origin;
    Position {
        x: origin.x,
        y: origin.y,
    }
}
#[cfg(not(target_os = "macos"))]
pub(super) fn display_offset(_: gpui::DisplayId) -> Position {
    Position::default()
}

pub fn body(r: Rect, s: &PanelStyle) -> Rect {
    let edge = f64::from(s.border.width);
    let height = s.header_height().min((r.h - 2. * edge).max(0.));
    Rect {
        x: r.x + PAD + edge,
        y: r.y
            + TOP
            + edge
            + if s.header.position == HeaderPosition::Top {
                height
            } else {
                0.
            },
        w: (r.w - 2. * edge).max(0.),
        h: (r.h - height - 2. * edge).max(0.),
    }
}
/// Keep floating resize gestures inside the body, clear of either title bar.
pub fn resize_corner(body: Rect) -> Rect {
    let w = 23_f64.min(body.w);
    let h = 23_f64.min(body.h);
    Rect {
        x: body.x + body.w - w,
        y: body.y + body.h - h,
        w,
        h,
    }
}
pub fn strip(g: &Group, s: &PanelStyle) -> Rect {
    let edge = f64::from(s.border.width);
    let h = s.header_height().min((g.rect.h - 2. * edge).max(0.));
    Rect {
        x: g.rect.x + edge,
        y: if s.header.position == HeaderPosition::Bottom {
            g.rect.y + g.rect.h - h - edge
        } else {
            g.rect.y + edge
        },
        w: (g.rect.w - 2. * edge).max(0.),
        h,
    }
}
pub fn screen_rect(mut r: Rect) -> Rect {
    r.x += PAD;
    r.y += TOP;
    r
}

/// Keep the active tab in the available strip. The panel picker also lists any overflow.
pub fn tab_slots(g: &Group, s: &PanelStyle) -> Vec<(String, Rect)> {
    let strip = strip(g, s);
    if strip.h <= 0. {
        return Vec::new();
    }
    let pad = s.header.padding as f64;
    let gap = s.header.tab_gap as f64;
    let reserve = if g.rect.w < 255. { 36. } else { 70. };
    let width = (strip.w - reserve - pad * 2.).max(1.);
    let count = ((width / (87. + gap)).floor() as usize)
        .max(1)
        .min(g.tabs.len());
    let active = g
        .tabs
        .iter()
        .position(|id| id == &g.active)
        .unwrap_or_default();
    let start = (active + 1).saturating_sub(count);
    let extent = ((width - gap * (count - 1) as f64) / count as f64).clamp(1., 135.);
    g.tabs
        .iter()
        .skip(start)
        .take(count)
        .enumerate()
        .map(|(i, id)| {
            (
                id.clone(),
                Rect {
                    x: strip.x + pad + (extent + gap) * i as f64,
                    y: strip.y,
                    w: extent,
                    h: strip.h,
                },
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bottom_header_and_resize_target_do_not_overlap() {
        let group = Group {
            rect: Rect {
                x: 30.,
                y: 12.,
                w: 300.,
                h: 200.,
            },
            tabs: vec!["a".into()],
            active: "a".into(),
            floating: true,
            collapsed: None,
            collapsible: false,
            overlay: None,
        };
        let mut style = PanelStyle::default();
        style.border.width = 5.;
        style.header.position = HeaderPosition::Bottom;
        style.header.height = 65.;
        let handle = resize_corner(body(group.rect, &style));
        let header = screen_rect(strip(&group, &style));
        assert_eq!(handle.y + handle.h, header.y);
        assert_eq!(handle.x + handle.w, header.x + header.w);
    }
}
