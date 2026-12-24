use super::*;
use dex_panels::Group;
use gpui::{
    AnyElement, Background as Fill, BoxShadow, Div, PathBuilder, Stateful, canvas, div,
    linear_color_stop, linear_gradient, point, prelude::*, px, rgb,
};

fn fill(material: Material, theme: Theme) -> Fill {
    let tint = material.tint.unwrap_or(theme.surface);
    let alpha = material.alpha();
    let sheen = material.sheen();
    if sheen == 0. {
        return rgb(tint).alpha(alpha).into();
    }
    let channel = |shift: u32| {
        let v = ((tint >> shift) & 255) as f32;
        (v + (255. - v) * sheen) as u32
    };
    let light = (channel(16) << 16) | (channel(8) << 8) | channel(0);
    linear_gradient(
        145.,
        linear_color_stop(rgb(light).alpha(alpha), 0.),
        linear_color_stop(rgb(tint).alpha(alpha), 0.7),
    )
}

fn path(
    shape: Shape,
    background: Fill,
    line: u32,
    width: f32,
    lamp: u32,
    inner: f32,
) -> AnyElement {
    canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let points: Vec<_> = shape
                .outline(bounds.size.width.into(), bounds.size.height.into())
                .into_iter()
                .map(|(x, y)| bounds.origin + point(px(x), px(y)))
                .collect();
            if points.len() < 3 {
                return;
            }
            let mut paint = |mut builder: PathBuilder, color: Fill| {
                builder.add_polygon(&points, true);
                if let Ok(path) = builder.build() {
                    window.paint_path(path, color)
                }
            };
            paint(PathBuilder::fill(), background);
            if inner > 0. {
                for i in [3., 2., 1.] {
                    paint(
                        PathBuilder::stroke(px(inner * i / 3.)),
                        rgb(lamp).alpha(0.06).into(),
                    );
                }
            }
            if width > 0. {
                paint(PathBuilder::stroke(px(2. * width)), rgb(line).into())
            }
        },
    )
    .absolute()
    .inset_0()
    .into_any_element()
}

fn lighting(border: &Border, color: u32, size: f32) -> Vec<BoxShadow> {
    let mut shadows: Vec<_> = border.shadow.iter().cloned().collect();
    let light = || BoxShadow::new(px(0.), px(0.), rgb(color).alpha(0.5).into());
    if size > 0. {
        shadows.push(light().blur_radius(px(size)))
    }
    if border.inner_glow > 0. {
        shadows.push(light().blur_radius(px(border.inner_glow)).inset())
    }
    shadows
}

// A BoxShadow follows the frame, including portions removed by a cut corner.
// Layer strokes on the actual outline underneath the fill for non-box shapes.
fn halo(shape: Shape, color: u32, size: f32) -> Div {
    let layer = div().absolute().inset_0();
    if size <= 0. {
        return layer;
    }
    layer.child(
        canvas(
            |_, _, _| (),
            move |bounds, _, window, _| {
                let points: Vec<_> = shape
                    .outline(bounds.size.width.into(), bounds.size.height.into())
                    .into_iter()
                    .map(|(x, y)| bounds.origin + point(px(x), px(y)))
                    .collect();
                if points.len() < 3 {
                    return;
                }
                for i in (1..=6).rev() {
                    let mut line = PathBuilder::stroke(px(size * i as f32 / 3.));
                    line.add_polygon(&points, true);
                    if let Ok(path) = line.build() {
                        window.paint_path(path, rgb(color).alpha(0.018 * (7 - i) as f32));
                    }
                }
            },
        )
        .absolute()
        .inset_0(),
    )
}
pub(super) fn surface(
    mut area: Stateful<Div>,
    b: &Panels,
    g: &Group,
    s: &PanelStyle,
) -> Stateful<Div> {
    let t = b.theme();
    let focused = b.layout().focus == g.active;
    let edge = &s.border;
    let line = edge.color.unwrap_or(if g.floating || focused {
        t.accent
    } else {
        t.line
    });
    let bg = fill(s.material, t);
    let lamp = edge.glow_color.unwrap_or(t.accent);
    let glow = if b.moving(&g.active) {
        edge.drag_glow
    } else if focused {
        edge.focus_glow
    } else {
        None
    }
    .unwrap_or(edge.glow);
    let custom = !matches!(s.shape, Shape::Square | Shape::Theme);
    let radius = if s.shape == Shape::Theme {
        t.radius
    } else {
        0.
    };
    if custom {
        // The contour already paints inner light. Never add a rectangular inset.
        if let Some(shadow) = &edge.shadow {
            area = area.shadow(vec![shadow.clone()]);
        } else if g.floating {
            area = area.child(halo(s.shape.clone(), 0, 10.).opacity(0.35));
        }
        if let Some(hover) = edge.hover_glow.filter(|&h| h != glow) {
            area = area
                .group("panel-light")
                .child(
                    halo(s.shape.clone(), lamp, glow).group_hover("panel-light", |d| d.invisible()),
                )
                .child(
                    halo(s.shape.clone(), lamp, hover)
                        .invisible()
                        .group_hover("panel-light", |d| d.visible()),
                );
        } else if glow > 0. {
            area = area.child(halo(s.shape.clone(), lamp, glow));
        }
        return area.child(div().absolute().inset_0().overflow_hidden().child(path(
            s.shape.clone(),
            bg,
            line,
            edge.width,
            lamp,
            edge.inner_glow,
        )));
    }
    let lights = lighting(edge, lamp, glow);
    if !lights.is_empty() {
        area = area.shadow(lights)
    } else if g.floating {
        area = area.shadow_lg()
    }
    if let Some(size) = edge.hover_glow {
        let hover = lighting(edge, lamp, size);
        area = area.hover(move |d| d.shadow(hover))
    }
    area.overflow_hidden()
        .rounded(px(radius))
        .bg(bg)
        .border(px(edge.width))
        .border_color(rgb(line))
}
