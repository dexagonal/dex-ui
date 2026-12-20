use crate::{
    Metrics, Position,
    geometry::{PAD, TOP, display_offset},
};
use dex_panels::Rect;
use gpui::{App, Bounds, DisplayId, Pixels, point, px, size};

#[derive(Clone, Copy, Debug)]
pub(super) struct Placement {
    pointer: Position,
    grab: Position,
    width: f64,
    height: f64,
    title_height: f64,
}

impl Placement {
    pub fn new(source: Metrics, group: Rect, start: Position, pointer: Position) -> Self {
        let local = start - source.origin;
        Self {
            pointer,
            grab: Position {
                x: local.x - group.x,
                y: local.y - group.y,
            },
            width: (group.w + 2. * PAD).clamp(520., 1100.),
            height: (group.h + TOP + PAD).clamp(380., 850.),
            title_height: source.title_height,
        }
    }

    pub fn resolve(self, cx: &App) -> Option<(DisplayId, Bounds<Pixels>)> {
        let display = cx
            .displays()
            .into_iter()
            .find(|display| {
                let p = self.pointer - display_offset(display.id());
                let bounds = display.bounds();
                bounds.contains(&point(px(p.x as f32), px(p.y as f32)))
            })
            .or_else(|| cx.primary_display())?;
        let bounds = self.fit(display_offset(display.id()), display.visible_bounds());
        Some((display.id(), bounds))
    }

    // GPUI takes a frame origin but a content size. Leave the system title
    // above the app toolbar, and keep the entire frame on the target display.
    fn fit(self, offset: Position, work: Bounds<Pixels>) -> Bounds<Pixels> {
        let origin = Position::from(work.origin);
        let width = f32::from(work.size.width) as f64;
        let height = f32::from(work.size.height) as f64 - self.title_height;
        let w = self.width.min(width).max(1.);
        let h = self.height.min(height).max(1.);
        let q = self.pointer - offset - origin;
        let x = (q.x - self.grab.x.min(w - 32.)).clamp(0., (width - w).max(0.));
        let y = (q.y - self.grab.y - self.title_height).clamp(0., (height - h).max(0.));
        Bounds::new(
            point(px((origin.x + x) as f32), px((origin.y + y) as f32)),
            size(px(w as f32), px(h as f32)),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn example(pointer: Position) -> Placement {
        Placement::new(
            Metrics {
                origin: Position { x: 100., y: 80. },
                width: 1200.,
                height: 800.,
                title_height: 28.,
            },
            Rect {
                x: 400.,
                y: 50.,
                w: 600.,
                h: 400.,
            },
            Position { x: 700., y: 210. },
            pointer,
        )
    }

    #[test]
    fn keeps_grab_offset_on_negative_and_display_local_coordinates() {
        let p = example(Position { x: -830., y: -430. });
        let work = Bounds::new(point(px(-1440.), px(-875.)), size(px(1440.), px(850.)));
        let global = p.fit(Position::default(), work);
        assert_eq!(global.origin, point(px(-1030.), px(-538.)));
        assert_eq!(global.size, size(px(624.), px(472.)));
        let local = p.fit(
            Position {
                x: -1440.,
                y: -900.,
            },
            Bounds::new(point(px(0.), px(25.)), work.size),
        );
        assert_eq!(local.origin, point(px(410.), px(362.)));
    }

    #[test]
    fn clamps_to_visible_work_area_including_native_title_bar() {
        let work = Bounds::new(point(px(20.), px(42.)), size(px(800.), px(600.)));
        let lower = example(Position { x: 820., y: 638. }).fit(Position::default(), work);
        assert_eq!(lower.origin, point(px(196.), px(142.)));
        let upper = example(Position { x: 0., y: 20. }).fit(Position::default(), work);
        assert_eq!(upper.origin, work.origin);
    }
}
