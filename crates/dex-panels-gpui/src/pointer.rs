use super::*;
use dex_panels::{Axis, Divider, Rect, Viewport, Zone};
use geometry::{strip, tab_slots};

#[derive(Clone)]
pub(super) enum Handle {
    Tab(String),
    Split(Divider, Vec<f64>),
    Frame { id: String, rect: Rect, size: bool },
}
impl Handle {
    pub(super) fn panel(&self) -> Option<&str> {
        match self {
            Self::Frame { id, .. } | Self::Tab(id) => Some(id),
            Self::Split(..) => None,
        }
    }
}
#[derive(Clone)]
pub(super) struct Target {
    pub window: String,
    pub frame: Option<Rect>,
    pub position: Position,
    pub label: String,
    pub valid: bool,
}
pub(super) struct Gesture {
    pub window: String,
    pub handle: Handle,
    start: Position,
    revision: u64,
    moved: bool,
    pub preview: Option<Layout>,
    pub target: Option<Target>,
    action: Option<Command>,
    tear_off: Option<(String, Placement)>,
}
#[derive(Debug, PartialEq)]
struct DropSite {
    zone: Zone,
    target: Option<String>,
    line: Option<Rect>,
}

fn locate(
    p: &Projection,
    v: Viewport,
    id: &str,
    q: Position,
    resolve: impl Fn(&dex_panels::Group) -> PanelStyle,
) -> Option<DropSite> {
    if q.x < 0. || q.y < 0. || q.x > v.width || q.y > v.height {
        return None;
    }
    for group in p.groups.iter().filter(|g| !g.floating) {
        if group.rect.zone(q.x, q.y).is_none() {
            continue;
        }
        let style = resolve(group);
        let bar = strip(group, &style);
        if !style.shape.contains(group.rect, q) {
            return None;
        }
        if bar.h > 0. && bar.zone(q.x, q.y).is_some() {
            for (tab, r) in tab_slots(group, &style) {
                if tab != id && r.zone(q.x, q.y).is_some() {
                    let after = q.x > r.x + r.w / 2.;
                    return Some(DropSite {
                        zone: if after { Zone::After } else { Zone::Before },
                        target: Some(tab),
                        line: Some(Rect {
                            x: r.x + if after { r.w } else { 0. } - 2.,
                            y: r.y + 2.,
                            w: 4.,
                            h: r.h - 4.,
                        }),
                    });
                }
            }
            if group.active != id {
                return Some(DropSite {
                    zone: Zone::Stack,
                    target: Some(group.active.clone()),
                    line: None,
                });
            }
        }
    }
    let edge = if q.x < 14. {
        Some(Zone::Left)
    } else if q.x > v.width - 14. {
        Some(Zone::Right)
    } else if q.y < 14. {
        Some(Zone::Top)
    } else if q.y > v.height - 14. {
        Some(Zone::Bottom)
    } else {
        None
    };
    if let Some(zone) = edge {
        return Some(DropSite {
            zone,
            target: None,
            line: None,
        });
    }
    let mut docked = false;
    for g in p.groups.iter().filter(|g| !g.floating) {
        docked = true;
        if let Some(zone) = g.rect.zone(q.x, q.y) {
            let t = if g.active == id {
                g.tabs.iter().find(|t| t.as_str() != id)?
            } else {
                &g.active
            };
            return Some(DropSite {
                zone,
                target: Some(t.to_owned()),
                line: None,
            });
        }
    }
    (!docked).then_some(DropSite {
        zone: Zone::Stack,
        target: None,
        line: None,
    })
}

pub(super) fn placement(zone: Zone) -> &'static str {
    match zone {
        Zone::Stack => "Stack as tab",
        Zone::Before => "Insert before",
        Zone::After => "Insert after",
        Zone::Left => "Split left",
        Zone::Right => "Split right",
        Zone::Top => "Split above",
        Zone::Bottom => "Split below",
    }
}

fn snap(x: f64, space: f64) -> f64 {
    [0., space * 0.5, space]
        .into_iter()
        .find(|t| (t - x).abs() <= 7.)
        .unwrap_or(x.clamp(0., space.max(0.)))
}
fn resize_frame(
    mut frame: Rect,
    r: Rect,
    v: Viewport,
    d: Position,
    size: bool,
    p: &dex_panels::Policy,
) -> Rect {
    if size {
        frame.w = ((r.w + d.x) / v.width)
            .max(p.min_width / v.width)
            .min(1. - frame.x);
        frame.h = ((r.h + d.y) / v.height)
            .max(p.min_height / v.height)
            .min(1. - frame.y);
    } else {
        frame.x = (snap(r.x + d.x, v.width - r.w) / v.width)
            .min(1. - frame.w)
            .max(0.);
        frame.y = (snap(r.y + d.y, v.height - r.h) / v.height)
            .min(1. - frame.h)
            .max(0.);
    }
    frame
}

impl Panels {
    pub(super) fn begin(
        &mut self,
        window: &str,
        mut handle: Handle,
        screen: Position,
        cx: &mut Context<Self>,
    ) {
        if self.busy {
            return;
        }
        self.menu = None;
        self.message = None;
        self.mark_active(window);
        if let Handle::Split(split, guides) = &mut handle
            && let Ok(p) = self.projection(window)
        {
            *guides = split.guides(&p.dividers);
        }
        self.gesture = Some(Gesture {
            window: window.to_owned(),
            handle,
            start: screen,
            revision: self.store.revision(),
            moved: false,
            preview: None,
            target: None,
            action: None,
            tear_off: None,
        });
        cx.notify();
    }
    fn target_at(&self, id: &str, screen: Position) -> Option<(Target, Option<Command>)> {
        let (window, w) = self
            .hosts
            .iter()
            .filter(|(_, w)| w.metrics.get().contains_frame(screen))
            .max_by_key(|(_, w)| w.stamp)?;
        let q = w.metrics.get().local(screen);
        let v = self.viewport(window).ok()?;
        let p = self.project(self.layout(), window).ok()?;
        let mut target = Target {
            window: window.clone(),
            position: q,
            frame: Some(Rect {
                x: 0.,
                y: 0.,
                w: v.width,
                h: v.height,
            }),
            valid: false,
            label: self.t("Choose a different destination"),
        };
        let Some(site) = locate(&p, v, id, q, |g| self.style(g, &g.active)) else {
            return Some((target, None));
        };
        let command = Command::Place {
            id: id.to_owned(),
            window: window.clone(),
            target: site.target,
            zone: site.zone,
            drag: true,
        };
        match self.layout().apply(&command, self.catalog()) {
            Ok(next) => {
                let projection = self.project(&next, window).ok()?;
                let dest = projection.groups.iter().find(|g| g.active == id)?;
                target.frame = Some(site.line.unwrap_or(dest.rect));
                target.label = self.t(placement(site.zone));
                target.valid = true;
                Some((target, Some(command)))
            }
            Err(error) => {
                target.label = self.t(match error {
                    Error::TransferDisabled => "This panel stays in this window.",
                    Error::DragDisabled => "Dragging is disabled.",
                    _ => "This placement is unavailable.",
                });
                Some((target, None))
            }
        }
    }
    pub(super) fn adjust(&self, window: &str, handle: &Handle, d: Position) -> Option<Command> {
        let v = self.viewport(window).ok()?;
        match handle {
            Handle::Tab(_) => None,
            Handle::Split(split, guides) => Some(Command::Resize {
                window: window.to_owned(),
                path: split.path.clone(),
                ratio: split.aligned_ratio(if split.axis == Axis::X { d.x } else { d.y }, guides),
            }),
            Handle::Frame { id, rect, size } => {
                let f = self
                    .layout()
                    .surface(window)
                    .ok()?
                    .floats
                    .iter()
                    .find(|f| &f.id == id)?;
                let frame = resize_frame(f.frame, *rect, v, d, *size, self.policy(id));
                Some(Command::Frame {
                    id: id.clone(),
                    frame,
                    drag: true,
                })
            }
        }
    }
    fn outside(
        &self,
        gesture: &Gesture,
        id: &str,
        screen: Position,
    ) -> Option<(Target, Placement)> {
        if !self.can_tear_off(id)
            || !screen.x.is_finite()
            || !screen.y.is_finite()
            || self
                .hosts
                .values()
                .any(|w| w.metrics.get().contains_frame(screen))
        {
            return None;
        }
        let source = self.metrics(&gesture.window)?;
        let projection = self.project(self.layout(), &gesture.window).ok()?;
        let group = projection
            .groups
            .iter()
            .find(|g| g.tabs.iter().any(|t| t == id))?;
        let placement = Placement::new(source, group.rect, gesture.start, screen);
        let target = Target {
            window: gesture.window.clone(),
            position: source.local(screen),
            frame: None,
            label: self.t("Release to open a new window"),
            valid: true,
        };
        Some((target, placement))
    }
    pub(super) fn track(&mut self, screen: Position, cx: &mut Context<Self>) {
        let Some(mut gesture) = self.gesture.take() else {
            return;
        };
        if gesture.revision != self.store.revision() {
            cx.notify();
            return;
        }
        let delta = screen - gesture.start;
        if !gesture.moved && delta.x.hypot(delta.y) < 4. {
            self.gesture = Some(gesture);
            return;
        }
        gesture.moved = true;
        gesture.tear_off = None;
        gesture.preview = None;
        gesture.target = None;
        gesture.action = None;
        let panel = match &gesture.handle {
            Handle::Tab(id) => Some(id),
            Handle::Frame {
                id, size: false, ..
            } if self
                .metrics(&gesture.window)
                .is_some_and(|m| !m.contains(screen)) =>
            {
                Some(id)
            }
            _ => None,
        };
        if let Some(id) = panel {
            if let Some((target, action)) = self.target_at(id, screen) {
                gesture.target = Some(target);
                gesture.action = action;
            } else if let Some((target, placement)) = self.outside(&gesture, id, screen) {
                gesture.target = Some(target);
                gesture.tear_off = Some((id.clone(), placement));
            }
        } else {
            gesture.action = self.adjust(&gesture.window, &gesture.handle, delta);
            gesture.preview = gesture
                .action
                .as_ref()
                .and_then(|cmd| self.layout().apply(cmd, self.catalog()).ok());
        }
        self.gesture = Some(gesture);
        cx.notify();
    }

    pub(super) fn end(&mut self, screen: Position, cx: &mut Context<Self>) {
        self.track(screen, cx);
        let Some(gesture) = self.gesture.take() else {
            return;
        };
        if gesture.revision != self.store.revision() {
            self.refusal(Error::Stale, cx);
            return;
        }
        if let Some((id, placement)) = gesture.tear_off {
            self.extract(id, Some(placement), cx)
        } else if let Some(cmd) = gesture.action {
            self.perform(cmd, cx)
        } else if !gesture.moved
            && let Handle::Tab(id) = gesture.handle
        {
            self.perform(Command::Focus { id }, cx)
        }
        cx.notify();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dex_panels::Group;
    #[test]
    fn screen_coordinates_track_window_origin_and_insets() {
        let m = Metrics {
            origin: Position { x: -1280., y: 45. },
            width: 800.,
            height: 550.,
            title_height: 28.,
        };
        let cursor = Position { x: -1200., y: 180. };
        assert!(m.contains(cursor));
        let title = Position { x: -1275., y: 26. };
        assert!(m.contains_frame(title));
        assert!(!m.contains(title));
        assert_eq!(m.local(cursor), Position { x: 68., y: 75. });
        assert!(!m.contains(Position { x: 0., y: 0. }));
    }
    #[test]
    fn distinguish_tab_insertion_center_and_outer_edges() {
        let v = Viewport {
            width: 800.,
            height: 650.,
            gap: 12.,
            compact: false,
        };
        let p = Projection {
            compact: false,
            groups: vec![Group {
                rect: Rect {
                    x: 0.,
                    y: 0.,
                    w: 800.,
                    h: 650.,
                },
                tabs: vec!["a".into(), "b".into()],
                active: "b".into(),
                floating: false,
                collapsed: None,
                collapsible: false,
                overlay: None,
            }],
            dividers: vec![],
        };
        let hit = |x, y| {
            locate(&p, v, "c", Position { x, y }, |g| {
                Appearance::default().resolve(g, &g.active)
            })
            .unwrap()
        };
        assert_eq!(hit(30., 15.).zone, Zone::Before);
        assert!(hit(116., 15.).line.is_some());
        assert_eq!(hit(430., 400.).zone, Zone::Stack);
        assert_eq!(hit(96., 220.).target, Some("b".into()));
        assert_eq!(hit(3., 220.).target, None);
        let mut a = Appearance::default();
        a.defaults.header.position = HeaderPosition::Bottom;
        a.defaults.header.height = 52.;
        a.defaults.shape = Shape::Chamfer([28.; 4]);
        let hit = |x, y| locate(&p, v, "c", Position { x, y }, |g| a.resolve(g, &g.active));
        assert!(hit(2., 2.).is_none());
        assert_eq!(hit(30., 615.).unwrap().zone, Zone::Before);
        assert_ne!(hit(30., 15.).unwrap().zone, Zone::Before);
        let rect = geometry::body(p.groups[0].rect, &a.defaults);
        assert_eq!(rect.y, geometry::TOP + 1.);
        assert_eq!(rect.h, 596.);
        a.defaults.header.position = HeaderPosition::Hidden;
        assert!(tab_slots(&p.groups[0], &a.defaults).is_empty());
        assert_eq!(geometry::body(p.groups[0].rect, &a.defaults).h, 648.);
    }
}
