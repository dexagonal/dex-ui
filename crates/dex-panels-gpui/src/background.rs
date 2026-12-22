use super::*;
use dex_panels::{Projection, Rect};
use geometry::{PAD, TOP};
use gpui::{AnyElement, Window, div, prelude::*, px};
use std::time::{Duration, Instant};

#[derive(Default)]
pub(super) struct Backdrop {
    epoch: Option<Instant>,
    pending: bool,
    #[cfg(feature = "shaders")]
    worker: Option<crate::shader::Worker>,
}

impl PanelWindow {
    fn schedule(&mut self, cx: &mut Context<Self>, fps: u8) {
        if self.backdrop.pending || fps == 0 {
            return;
        }
        self.backdrop.pending = true;
        cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_secs_f64(1. / fps.min(60) as f64))
                .await;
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
        let has_shader = a.shader.is_some();
        #[cfg(not(feature = "shaders"))]
        let has_shader = false;
        if a.background.is_none() && !has_shader {
            #[cfg(feature = "shaders")]
            {
                self.backdrop.worker = None;
            }
            self.backdrop.epoch = None;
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
        let shader = a
            .shader
            .clone()
            .filter(|_| motion && !a.reduced_transparency);
        #[cfg(feature = "shaders")]
        if let Some(ref program) = shader {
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
            content = worker.frame(scene, bounds, a, time, fps);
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
        if motion {
            self.schedule(cx, fps)
        }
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
