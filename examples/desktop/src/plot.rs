use crate::data::Signal;
use dex_panels_gpui::PanelFrame;
use gpui::{
    AnyElement, Bounds, FontWeight, Path, PathBuilder, Pixels, canvas, div, point, prelude::*, px,
    rgb,
};
use std::cell::RefCell;
use std::rc::Rc;

struct Traces {
    signal: Signal,
    bounds: Bounds<Pixels>,
    paths: Vec<(Path, f32)>,
}
#[derive(Clone, Default)]
pub struct Plots(Rc<RefCell<Vec<Option<Traces>>>>);

impl Plots {
    pub fn new() -> Self {
        Self(Rc::new(RefCell::new((0..7).map(|_| None).collect())))
    }
    pub fn wave(&self, s: Signal, small: bool, f: &PanelFrame) -> AnyElement {
        let color = s.tint(f.dark);
        let t = f.theme;
        let cache = self.clone();
        let slot = if small { s.index + 1 } else { 0 };
        canvas(
            |_, _, _| (),
            move |bounds, _, window, _| {
                let mut charts = cache.0.borrow_mut();
                if charts[slot]
                    .as_ref()
                    .is_none_or(|c| c.signal != s || c.bounds != bounds)
                {
                    charts[slot] = Some(trace(s, bounds, small));
                }
                if let Some(chart) = &charts[slot] {
                    for (line, opacity) in &chart.paths {
                        let ink = if *opacity < 0. {
                            rgb(t.line)
                        } else {
                            rgb(color).alpha(*opacity)
                        };
                        window.paint_path(line.clone(), ink);
                    }
                }
            },
        )
        .size_full()
        .into_any_element()
    }
    pub fn scope(&self, s: Signal, f: &PanelFrame) -> AnyElement {
        let t = f.theme;
        let label = div()
            .flex()
            .justify_between()
            .items_center()
            .child(
                div()
                    .truncate()
                    .text_size(px(25.))
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(s.label()),
            )
            .child(
                div()
                    .text_size(px(16.))
                    .font_weight(FontWeight::SEMIBOLD)
                    .text_color(rgb(s.tint(f.dark)))
                    .child(s.pitch()),
            );
        let axis = div()
            .w_full()
            .flex()
            .justify_between()
            .text_color(rgb(t.muted))
            .text_size(px(11.))
            .children([0, 2, 4, 6, 8, 10].map(|i| div().child(format!("{i} ms"))));
        div()
            .size_full()
            .flex()
            .flex_col()
            .p(px(if f.body.h < 200. { 12. } else { 22. }))
            .gap(px(12.))
            .child(label)
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .overflow_hidden()
                    .child(self.wave(s, false, f)),
            )
            .child(axis)
            .into_any_element()
    }
}
fn trace(s: Signal, bounds: Bounds<Pixels>, small: bool) -> Traces {
    let w = f32::from(bounds.size.width);
    let h = f32::from(bounds.size.height);
    let xy = |x: f32, y: f32| bounds.origin + point(px(x * w), px(y * h));
    let mut paths = vec![];
    if !small {
        let mut path = PathBuilder::stroke(px(0.8));
        for n in 0..=10 {
            let x = n as f32 / 10.;
            path.move_to(xy(x, 0.));
            path.line_to(xy(x, 1.));
        }
        for n in 0..=8 {
            let y = n as f32 / 8.;
            path.move_to(xy(0., y));
            path.line_to(xy(1., y));
        }
        if let Ok(grid) = path.build() {
            paths.push((grid, -1.))
        }
    }
    let count = if small {
        100
    } else {
        (w as usize).clamp(360, 1800)
    };
    let sample = s.sample();
    for trail in (0..=if small { 0 } else { 12 }).rev() {
        let mut line = PathBuilder::stroke(px(if trail == 0 && !small { 2.45 } else { 1.25 }));
        for i in 0..=count {
            let x = i as f32 / count as f32;
            let p = xy(x, 0.5 - 0.46 * sample(x, trail as f32 * 0.145));
            if i == 0 {
                line.move_to(p)
            } else {
                line.line_to(p)
            }
        }
        if let Ok(path) = line.build() {
            paths.push((
                path,
                if trail == 0 {
                    1.
                } else {
                    0.25 - 0.01 * trail as f32
                },
            ))
        }
    }
    Traces {
        signal: s,
        bounds,
        paths,
    }
}

pub fn spectrum(s: Signal, f: &PanelFrame) -> AnyElement {
    let t = f.theme;
    let color = s.tint(f.dark);
    let small = f.body.w < 420. || f.body.h < 165.;
    let bars = s.levels().into_iter().enumerate().map(|(i, level)| {
        let bar = div()
            .w_full()
            .flex_1()
            .flex()
            .items_end()
            .rounded(px(6.))
            .bg(rgb(color).alpha(0.08))
            .overflow_hidden()
            .child(
                div()
                    .w_full()
                    .rounded_t(px(6.))
                    .h(gpui::relative(level / 0.6))
                    .bg(rgb(color).alpha(0.94 - i as f32 * 0.09)),
            );
        div()
            .h_full()
            .flex_1()
            .min_w_0()
            .flex()
            .flex_col()
            .gap_1()
            .items_center()
            .text_size(px(12.))
            .child(bar)
            .child(format!("{}×", i + 1))
            .when(!small, |b| {
                b.child(
                    div()
                        .text_size(px(11.))
                        .text_color(rgb(t.muted))
                        .child(format!("{:.0} Hz", s.params[0] * (i + 1) as f32)),
                )
            })
    });
    let head = div()
        .flex()
        .justify_between()
        .child(
            div()
                .font_weight(FontWeight::SEMIBOLD)
                .child("Harmonic levels"),
        )
        .when(!small, |v| {
            v.child(div().text_color(rgb(t.muted)).child(s.pitch()))
        });
    div()
        .size_full()
        .p(px(if small { 10. } else { 20. }))
        .flex()
        .flex_col()
        .gap(px(14.))
        .child(head)
        .child(
            div()
                .flex()
                .flex_1()
                .min_h_0()
                .gap(px(if small { 7. } else { 18. }))
                .children(bars),
        )
        .into_any_element()
}
