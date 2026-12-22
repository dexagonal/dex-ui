use crate::Position;
use dex_panels::Rect;

/// Radii start at the upper left and go clockwise. Polygon coordinates are fractions of the frame.
#[derive(Clone, Debug, Default, PartialEq)]
pub enum Shape {
    #[default]
    Theme,
    Square,
    Round([f32; 4]),
    Continuous([f32; 4]),
    Chamfer([f32; 4]),
    Polygon(Vec<(f32, f32)>),
}
// Reuse the same unit curves for the border, hit test and optional GPU backdrop.
const SEGMENTS: usize = 10;
type Curve = [(f32, f32); SEGMENTS + 1];

fn unit_curve(continuous: bool) -> &'static Curve {
    use std::sync::LazyLock;
    static ROUND: LazyLock<Curve> = LazyLock::new(|| {
        std::array::from_fn(|i| {
            if i == SEGMENTS {
                return (0., 1.);
            }
            let angle = std::f32::consts::FRAC_PI_2 * i as f32 / SEGMENTS as f32;
            (angle.cos(), angle.sin())
        })
    });
    static SMOOTH: LazyLock<Curve> = LazyLock::new(|| ROUND.map(|(x, y)| (x.sqrt(), y.sqrt())));
    if continuous { &SMOOTH } else { &ROUND }
}

impl Shape {
    // Points outside all four corner boxes never need a path traversal.
    pub(crate) fn corner_extent(&self, w: f32, h: f32) -> f32 {
        match self {
            Self::Round(r) | Self::Continuous(r) | Self::Chamfer(r) => r
                .iter()
                .copied()
                .filter(|v| v.is_finite())
                .fold(0., f32::max)
                .min(w.min(h) * 0.5),
            _ => 0.,
        }
    }

    pub(crate) fn outline(&self, w: f32, h: f32) -> Vec<(f32, f32)> {
        if w <= 0. || h <= 0. {
            return vec![];
        }
        let corners = match self {
            Self::Round(r) | Self::Continuous(r) | Self::Chamfer(r) => r,
            Self::Polygon(points)
                if (3..=256).contains(&points.len())
                    && points
                        .iter()
                        .all(|(x, y)| (0.0..=1.0).contains(x) && (0.0..=1.0).contains(y)) =>
            {
                return points.iter().map(|(x, y)| (w * x, h * y)).collect();
            }
            _ => return vec![(0., 0.), (w, 0.), (w, h), (0., h)],
        };
        let curve: &[(f32, f32)] = if matches!(self, Self::Chamfer(_)) {
            &[(1., 0.), (0., 1.)]
        } else {
            unit_curve(matches!(self, Self::Continuous(_)))
        };
        let mut path = Vec::with_capacity(curve.len() * 4);
        for (i, &r) in corners.iter().enumerate() {
            let r = if r.is_finite() {
                r.clamp(0., w.min(h) * 0.5)
            } else {
                0.
            };
            let x = if i == 0 || i == 3 { r } else { w - r };
            let y = if i < 2 { r } else { h - r };
            if r == 0. {
                path.push((x, y));
                continue;
            }
            for &(u, v) in curve {
                let (dx, dy) = match i {
                    0 => (-u, -v),
                    1 => (v, -u),
                    2 => (u, v),
                    _ => (-v, u),
                };
                path.push((x + r * dx, y + r * dy));
            }
        }
        path
    }
    pub fn contains(&self, r: Rect, p: Position) -> bool {
        if r.w <= 0. || r.h <= 0. || p.x < r.x || p.y < r.y || p.x > r.x + r.w || p.y > r.y + r.h {
            return false;
        }
        if matches!(self, Self::Theme | Self::Square) {
            return true;
        }
        let (x, y) = ((p.x - r.x) as f32, (p.y - r.y) as f32);
        let (w, h) = (r.w as f32, r.h as f32);
        let edge = self.corner_extent(w, h);
        if edge > 0. && x < w && y < h && (x.min(w - x) >= edge || y.min(h - y) >= edge) {
            return true;
        }
        let points = self.outline(w, h);
        let Some(&(mut u, mut v)) = points.last() else {
            return false;
        };
        let mut inside = false;
        for (a, b) in points {
            if (b > y) != (v > y) && x < (u - a) * (y - b) / (v - b) + a {
                inside = !inside
            }
            u = a;
            v = b;
        }
        inside
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn asymmetric_corners_keep_their_endpoints_and_exclude_the_cutouts() {
        let rect = Rect {
            x: 13.,
            y: 7.,
            w: 200.,
            h: 100.,
        };
        for shape in [
            Shape::Round([12., 18., 20., 16.]),
            Shape::Continuous([12., 18., 20., 16.]),
            Shape::Chamfer([12., 18., 20., 16.]),
        ] {
            let path = shape.outline(200., 100.);
            let n = path.len() / 4;
            assert_eq!(path[0], (0., 12.));
            assert_eq!(path[n - 1], (12., 0.));
            assert_eq!(path[n], (182., 0.));
            assert_eq!(path[2 * n], (200., 80.));
            assert_eq!(path[3 * n], (16., 100.));
            assert!(shape.contains(rect, Position { x: 113., y: 8. }));
            assert!(!shape.contains(rect, Position { x: 13., y: 7. }));
            assert!(!shape.contains(
                rect,
                Position {
                    x: 212.99,
                    y: 106.99
                }
            ));
        }
        let cut = Shape::Polygon(vec![(0., 0.), (1., 0.), (0., 1.)]);
        assert!(!cut.contains(rect, Position { x: 113., y: 100. }));
    }
}
