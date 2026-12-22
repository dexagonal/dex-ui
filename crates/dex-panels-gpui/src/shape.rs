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
impl Shape {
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
        let n = if matches!(self, Self::Chamfer(_)) {
            1
        } else {
            10
        };
        let mut path = Vec::with_capacity((n + 1) * 4);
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
            let power = |v: f32| {
                let v = if v.abs() < 0.000001 { 0. } else { v };
                if matches!(self, Self::Continuous(_)) {
                    v.signum() * v.abs().sqrt()
                } else {
                    v
                }
            };
            for j in 0..=n {
                let angle = std::f32::consts::FRAC_PI_2 * (2. + i as f32 + j as f32 / n as f32);
                path.push((x + r * power(angle.cos()), y + r * power(angle.sin())));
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
        let points = self.outline(r.w as f32, r.h as f32);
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
