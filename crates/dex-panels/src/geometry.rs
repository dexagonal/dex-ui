use crate::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

const STRIP: f64 = 44.;

#[derive(Debug, Copy, Clone, Serialize, Deserialize)]
pub struct Viewport {
    pub width: f64,
    pub height: f64,
    pub gap: f64,
    #[serde(default)]
    pub compact: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Projection {
    pub compact: bool,
    pub groups: Vec<Group>,
    pub dividers: Vec<Divider>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Group {
    pub rect: Rect,
    pub tabs: Vec<String>,
    pub active: String,
    pub floating: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub collapsed: Option<Axis>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub collapsible: bool,
    /// Bounds for an optional live preview beside the strip.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub overlay: Option<Rect>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Divider {
    pub rect: Rect,
    pub axis: Axis,
    pub path: String,
    pub span: f64,
    pub offset: f64,
    pub low: f64,
    pub high: f64,
    pub enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    /// The adjacent group to toggle, identified by its active tab.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub toggle: Option<String>,
}

impl Divider {
    /// Fixed offsets in this splitter's local coordinates. Cache these for a gesture.
    /// Ancestors, descendants and linked peers can move with the splitter.
    pub fn guides(&self, peers: &[Divider]) -> Vec<f64> {
        let origin = |d: &Divider| match d.axis {
            Axis::X => d.rect.x,
            Axis::Y => d.rect.y,
        };
        peers
            .iter()
            .filter(|d| {
                d.axis == self.axis
                    && (self.link.is_none() || self.link != d.link)
                    && !d.path.starts_with(&self.path)
                    && !self.path.starts_with(&d.path)
            })
            .map(|d| origin(d) - origin(self) + self.offset)
            .collect()
    }

    pub fn ratio(&self, delta: f64) -> f64 {
        self.aligned_ratio(delta, &[])
    }

    pub fn aligned_ratio(&self, delta: f64, guides: &[f64]) -> f64 {
        let v = (self.offset + delta).clamp(self.low, self.high);
        let mut best = v;
        let mut distance = f64::INFINITY;
        let fractions = [0.5, 1. / 3., 2. / 3.].map(|f| f * self.span);
        for position in guides.iter().chain(&fractions).copied() {
            let diff = (v - position).abs();
            if diff <= 5. && diff < distance && (self.low..=self.high).contains(&position) {
                best = position;
                distance = diff;
            }
        }
        best / self.span
    }
}

impl Rect {
    pub fn zone(&self, x: f64, y: f64) -> Option<Zone> {
        let u = (x - self.x) / self.w;
        let v = (y - self.y) / self.h;
        if !(0.0..=1.0).contains(&u) || !(0.0..=1.0).contains(&v) {
            return None;
        }
        Some(if u < 0.24 {
            Zone::Left
        } else if u > 0.76 {
            Zone::Right
        } else if v < 0.25 {
            Zone::Top
        } else if v > 0.75 {
            Zone::Bottom
        } else {
            Zone::Stack
        })
    }

    fn fit_float(&self, frame: Rect, p: &Policy) -> Rect {
        let w = (self.w * frame.w).max(p.min_width).min(self.w);
        let h = (self.h * frame.h).max(p.min_height).min(self.h);
        Rect {
            x: (self.w * frame.x).min(self.w - w),
            y: (self.h * frame.y).min(self.h - h),
            w,
            h,
        }
    }

    fn divide(&self, axis: Axis, offset: f64, gap: f64) -> (Self, Self, Self) {
        let Rect { x, y, w, h } = *self;
        match axis {
            Axis::X => (
                Self { w: offset, ..*self },
                Self {
                    x: x + offset,
                    w: gap,
                    ..*self
                },
                Self {
                    x: x + offset + gap,
                    w: w - offset - gap,
                    ..*self
                },
            ),
            Axis::Y => (
                Self { h: offset, ..*self },
                Self {
                    y: y + offset,
                    h: gap,
                    ..*self
                },
                Self {
                    y: y + offset + gap,
                    h: h - offset - gap,
                    ..*self
                },
            ),
        }
    }
}

impl Node {
    fn align(&mut self, group: &str, value: f64) {
        if let Node::Split {
            ratio,
            link,
            first,
            second,
            ..
        } = self
        {
            if link.as_deref() == Some(group) {
                *ratio = value;
            }
            first.align(group, value);
            second.align(group, value);
        }
    }

    fn minimum(&self, axis: Axis, c: &Rules<'_>, gap: f64) -> f64 {
        match self {
            Self::Stack { tabs, .. } => tabs
                .iter()
                .map(|id| {
                    if axis == Axis::X {
                        c[id].min_width
                    } else {
                        c[id].min_height
                    }
                })
                .fold(0., f64::max),
            Self::Split {
                axis: direction,
                first,
                second,
                collapsed,
                ..
            } => {
                let rail = if *direction == axis {
                    STRIP
                } else {
                    2. * STRIP
                };
                let a = if *collapsed == Some(Side::First) {
                    rail
                } else {
                    first.minimum(axis, c, gap)
                };
                let b = if *collapsed == Some(Side::Second) {
                    rail
                } else {
                    second.minimum(axis, c, gap)
                };
                if axis == *direction {
                    a + b + gap
                } else {
                    a.max(b)
                }
            }
        }
    }

    fn tab_id(&self) -> Option<&str> {
        match self {
            Self::Stack { active, .. } => Some(active),
            Self::Split { .. } => None,
        }
    }

    fn arrange(
        &self,
        out: &mut Projection,
        r: Rect,
        path: &str,
        gap: f64,
        c: &Rules<'_>,
        locked: &mut BTreeSet<String>,
    ) {
        match self {
            Self::Stack { tabs, active } => out.groups.push(Group {
                rect: r,
                tabs: tabs.clone(),
                active: active.clone(),
                floating: false,
                collapsed: None,
                collapsible: false,
                overlay: None,
            }),
            Self::Split {
                first,
                second,
                ratio,
                axis,
                link,
                collapsed,
            } => {
                let span = (if *axis == Axis::X { r.w } else { r.h }) - gap;
                let fixed = collapsed.map(|side| {
                    if side == Side::First {
                        STRIP
                    } else {
                        span - STRIP
                    }
                });
                let low = fixed.unwrap_or_else(|| first.minimum(*axis, c, gap));
                let high = fixed.unwrap_or_else(|| (span - second.minimum(*axis, c, gap)).max(low));
                let offset = (span * ratio).round().clamp(low, high);
                let (a, rect, b) = r.divide(*axis, offset, gap);
                let enabled = collapsed.is_none() && self.resizable(c);
                // Folded tracks share the ratio and policy, never their fixed strip bounds.
                if collapsed.is_some()
                    && let Some(link) = link
                    && !self.resizable(c)
                {
                    locked.insert(link.clone());
                }
                let toggle = match collapsed {
                    Some(Side::First) => first.tab_id(),
                    Some(Side::Second) => second.tab_id(),
                    None if !enabled => None,
                    None if offset < span / 2. => first.tab_id().or_else(|| second.tab_id()),
                    None => second.tab_id().or_else(|| first.tab_id()),
                };
                out.dividers.push(Divider {
                    rect,
                    axis: *axis,
                    path: path.into(),
                    offset,
                    span,
                    low,
                    high,
                    enabled,
                    link: link.clone().filter(|_| collapsed.is_none()),
                    toggle: toggle.map(str::to_owned),
                });
                for (child, frame, side, suffix) in
                    [(first, a, Side::First, '0'), (second, b, Side::Second, '1')]
                {
                    child.arrange(out, frame, &format!("{path}{suffix}"), gap, c, locked);
                    if child.tab_id().is_some()
                        && let Some(group) = out.groups.last_mut()
                    {
                        group.collapsible = enabled;
                        if *collapsed == Some(side) {
                            let desired = (span * ratio).round();
                            let leading = side == Side::First;
                            let extent = if leading { desired } else { span - desired }
                                .max(child.minimum(*axis, c, gap))
                                .min(span - STRIP);
                            group.collapsed = Some(*axis);
                            group.overlay = Some(if leading {
                                b.divide(*axis, extent, 0.).0
                            } else {
                                a.divide(*axis, offset - extent, 0.).2
                            });
                        }
                    }
                }
            }
        }
    }
}

impl Layout {
    pub fn project(&self, window: &str, v: Viewport, c: &Catalog) -> Result<Projection> {
        self.validate(c)?;
        let c = &Rules {
            layout: self,
            base: c,
        };
        if ![v.width, v.height, v.gap]
            .iter()
            .all(|n| n.is_finite() && *n >= 0. && *n <= 1e7)
        {
            return Err(Error::Invalid);
        }
        let w = self.surface(window)?;
        let r = Rect {
            x: 0.,
            y: 0.,
            w: v.width,
            h: v.height,
        };
        let compact = v.compact
            || w.root.as_ref().is_some_and(|n| {
                n.minimum(Axis::X, c, v.gap) > v.width || n.minimum(Axis::Y, c, v.gap) > v.height
            });
        let mut out = Projection {
            compact,
            groups: vec![],
            dividers: vec![],
        };
        if compact {
            let tabs: Vec<_> = w.panels().into_iter().map(str::to_string).collect();
            if let Some(first) = tabs.first() {
                let active = if tabs.contains(&self.focus) {
                    self.focus.clone()
                } else {
                    tabs.iter()
                        .find(|t| w.root.as_ref().is_some_and(|n| n.active(t)))
                        .unwrap_or(first)
                        .clone()
                };
                out.groups.push(Group {
                    rect: r,
                    tabs,
                    active,
                    floating: false,
                    collapsed: None,
                    collapsible: false,
                    overlay: None,
                });
            }
            return Ok(out);
        }
        let mut locked = BTreeSet::new();
        if let Some(n) = &w.root {
            n.arrange(&mut out, r, "", v.gap, c, &mut locked);
        }
        // Linked tracks can have different minima. Clamp the shared preference
        // before projecting the affected grid without changing the saved ratio.
        let bounds = out.synchronize(&locked);
        if let Some(n) = &w.root
            && !bounds.is_empty()
        {
            let mut adjusted = n.clone();
            for (key, value) in bounds {
                adjusted.align(&key, value);
            }
            out.groups.clear();
            out.dividers.clear();
            adjusted.arrange(&mut out, r, "", v.gap, c, &mut locked);
            out.synchronize(&locked);
        }
        for f in &w.floats {
            out.groups.push(Group {
                rect: r.fit_float(f.frame, &c[&f.id]),
                tabs: vec![f.id.clone()],
                active: f.id.clone(),
                floating: true,
                collapsed: None,
                collapsible: false,
                overlay: None,
            });
        }
        Ok(out)
    }
}

impl Projection {
    fn synchronize(&mut self, locked: &BTreeSet<String>) -> Vec<(String, f64)> {
        let mut clamps = Vec::new();
        let linked: Vec<_> = self
            .dividers
            .iter()
            .filter(|d| d.link.is_some())
            .cloned()
            .collect();
        for d in self.dividers.iter_mut().filter(|d| d.link.is_some()) {
            if d.link.as_ref().is_some_and(|link| locked.contains(link)) {
                d.enabled = false;
            }
            for other in linked.iter().filter(|o| o.link == d.link) {
                d.enabled &= other.enabled;
                d.low = d.low.max(other.low / other.span * d.span);
                d.high = d.high.min(other.high / other.span * d.span);
            }
            if d.low > d.high {
                d.enabled = false;
                d.high = d.low;
            } else if (d.offset < d.low || d.offset > d.high)
                && let Some(link) = &d.link
            {
                clamps.push((link.clone(), d.offset.clamp(d.low, d.high) / d.span));
            }
            if !d.enabled {
                d.toggle = None;
            }
        }
        clamps
    }
}
