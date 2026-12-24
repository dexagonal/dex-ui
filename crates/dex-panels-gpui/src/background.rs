use super::*;
use dex_panels::{Projection, Rect};
use geometry::{PAD, TOP, screen_rect};
use gpui::{AnyElement, PathBuilder, Window, canvas, div, point, prelude::*, px, rgb};
use std::time::{Duration, Instant};

// GPUI clips layers to rectangles. Cut panel-shaped holes in the canvas colour
// above the shader, below shadows and grips. Keep this in the cached foreground
// so shader ticks can reuse it at the native display resolution.
pub(super) fn cutouts(board: &Panels, scene: &Projection) -> impl IntoElement {
    let theme = board.theme();
    let holes: Vec<_> = scene
        .groups
        .iter()
        .filter(|g| !g.floating)
        .map(|g| {
            let r = screen_rect(g.rect);
            let shape = match board.style(g, &g.active).shape {
                Shape::Theme => Shape::Round([theme.radius; 4]),
                shape => shape,
            };
            let origin = point(px(r.x as f32), px(r.y as f32));
            shape
                .outline(r.w as f32, r.h as f32)
                .into_iter()
                .map(|(x, y)| origin + point(px(x), px(y)))
                .collect::<Vec<_>>()
        })
        .collect();
    canvas(
        |_, _, _| (),
        move |bounds, _, window, _| {
            let mut path = PathBuilder::fill();
            path.add_polygon(
                &[
                    bounds.origin,
                    bounds.top_right(),
                    bounds.bottom_right(),
                    bounds.bottom_left(),
                ],
                true,
            );
            for mut points in holes {
                if points.len() < 3 {
                    continue;
                }
                for p in &mut points {
                    *p = bounds.origin + *p;
                }
                path.add_polygon(&points, true);
            }
            if let Ok(mask) = path.build() {
                window.paint_path(mask, rgb(theme.canvas));
            }
        },
    )
    .absolute()
    .inset_0()
}

#[derive(Default)]
pub(super) struct Backdrop {
    epoch: Option<Instant>,
    next: Option<(u8, Instant)>,
    pending: bool,
    #[cfg(feature = "shaders")]
    worker: Option<crate::shader::Worker>,
}

impl Backdrop {
    pub(super) fn animating(&self) -> bool {
        self.next.is_some()
    }

    fn delay(&mut self, now: Instant, fps: u8) -> Duration {
        let step = Duration::from_secs_f64(1. / f64::from(fps.clamp(1, 60)));
        // A 24 Hz animation on a 60 Hz display alternates two and three refreshes.
        // Measure from the previous deadline to avoid accumulating display latency.
        let due = self
            .next
            .filter(|(rate, _)| *rate == fps)
            .map(|(_, due)| due + step)
            .filter(|due| *due > now)
            .unwrap_or(now + step);
        self.next = Some((fps, due));
        due - now
    }
}

impl PanelWindow {
    fn schedule(&mut self, cx: &mut Context<Self>, fps: u8) {
        if fps == 0 {
            self.backdrop.next = None;
            return;
        }
        if self.backdrop.pending {
            return;
        }
        self.backdrop.pending = true;
        let delay = self.backdrop.delay(Instant::now(), fps);
        cx.spawn(async move |this, cx| {
            cx.background_executor().timer(delay).await;
            let _ = this.update(cx, |this, cx| {
                this.backdrop.pending = false;
                cx.notify()
            });
        })
        .detach()
    }
    pub(super) fn background(
        &mut self,
        scene: &Projection,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        let b = self.panels.read(cx);
        let a = b.appearance();
        #[cfg(feature = "shaders")]
        let shader = a.shader.as_ref().filter(|_| !a.reduced_transparency);
        #[cfg(feature = "shaders")]
        let has_shader = shader.is_some();
        #[cfg(not(feature = "shaders"))]
        let has_shader = false;
        if a.background.is_none() && !has_shader {
            #[cfg(feature = "shaders")]
            {
                self.backdrop.worker = None;
            }
            self.backdrop.epoch = None;
            self.backdrop.next = None;
            return None;
        }
        let m = self.metrics.get();
        let bounds = Rect {
            x: PAD,
            y: TOP,
            w: (m.width - 2. * PAD).max(0.),
            h: (m.height - PAD - TOP).max(0.),
        };
        let motion = a.motion() && window.is_visible();
        let theme = b.theme();
        #[cfg(feature = "shaders")]
        let mut fps = a.fps;
        #[cfg(not(feature = "shaders"))]
        let fps = a.fps;
        let mut content = None;
        #[cfg(feature = "shaders")]
        if let Some(program) = shader.filter(|_| motion) {
            fps = if fps == 0 { 24 } else { fps };
            if self
                .backdrop
                .worker
                .as_ref()
                .is_none_or(|w| !w.matches(program))
            {
                self.backdrop.worker = Some(crate::shader::Worker::new(program));
            }
        } else {
            self.backdrop.worker = None;
        }
        let custom = a.background.clone();
        let transparency = !a.reduced_transparency;
        let time = if motion {
            self.backdrop
                .epoch
                .get_or_insert_with(Instant::now)
                .elapsed()
                .as_secs_f32()
        } else {
            0.
        };
        #[cfg(feature = "shaders")]
        if let Some(worker) = &mut self.backdrop.worker {
            content = worker.frame(scene, bounds, |g| b.style(g, &g.active), time, fps);
            if worker.failed() {
                fps = if custom.is_some() { a.fps } else { 0 }
            }
        }
        #[cfg(not(feature = "shaders"))]
        let _ = scene;
        if content.is_none()
            && let Some(render) = custom
        {
            content = Some(render(
                BackgroundContext {
                    window: &self.id,
                    theme,
                    bounds,
                    motion,
                    transparency,
                    seconds: time,
                },
                window,
                cx,
            ))
        }
        if content.is_none() && fps == 0 {
            self.backdrop.epoch = None
        }
        self.schedule(cx, if motion { fps } else { 0 });
        content.map(|child| {
            div()
                .absolute()
                .left(px(PAD as f32))
                .top(px(TOP as f32))
                .w(px(bounds.w as f32))
                .h(px(bounds.h as f32))
                .overflow_hidden()
                .child(child)
                .into_any_element()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn jitter_does_not_accumulate_and_a_long_pause_never_queues_catch_up_frames() {
        let mut b = Backdrop::default();
        let start = Instant::now();
        let step = b.delay(start, 24);
        let late = Duration::from_millis(8);
        assert_eq!(b.delay(start + step + late, 24), step - late);
        assert_eq!(b.delay(start + Duration::from_secs(2), 24), step);
        assert_eq!(
            b.delay(start + Duration::from_secs(3), 5),
            Duration::from_millis(200)
        );
    }
}
