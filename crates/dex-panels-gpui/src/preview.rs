use super::*;
use dex_panels::{Group, Rect};
use geometry::{body, screen_rect};
use gpui::{
    AnyElement, App, MouseDownEvent, MouseExitEvent, MouseMoveEvent, Role, Window, canvas, div,
    prelude::*, px,
};
use input::Request;
use std::time::Duration;
use view::box_at;

pub(super) struct Preview {
    window: String,
    id: String,
    sticky: bool,
    inside: bool,
}

impl Panels {
    /// Currently previewed view, without changing the saved selection.
    pub fn preview(&self, window: &str) -> Option<&str> {
        self.preview
            .as_ref()
            .filter(|p| p.window == window)
            .map(|p| p.id.as_str())
    }

    pub(super) fn clear_preview(&mut self) {
        self.hover = None;
        self.preview = None;
    }

    pub(super) fn strip_action(
        &mut self,
        window: &str,
        id: String,
        action: StripAction,
        hover: bool,
        cx: &mut Context<Self>,
    ) {
        self.hover = None;
        match action {
            StripAction::Expand => self.perform(Command::Expand { id, select: true }, cx),
            StripAction::Overlay => {
                let close = self
                    .preview
                    .as_ref()
                    .is_some_and(|p| p.sticky && p.id == id);
                self.preview = (!close).then(|| Preview {
                    window: window.into(),
                    id,
                    sticky: !hover,
                    inside: false,
                });
                cx.notify();
            }
            StripAction::None => {}
        }
    }

    pub(super) fn hover_tab(
        &mut self,
        window: &str,
        id: &str,
        rule: PanelCollapse,
        cx: &mut Context<Self>,
    ) {
        if self.preview.as_ref().is_some_and(|p| p.sticky)
            || self.gesture.is_some()
            || self.menu.is_some()
        {
            return;
        }
        self.hover = None;
        if self.preview(window) == Some(id) {
            return;
        }
        // Dismiss the previous tab before waiting for this tab's hover delay.
        if self.preview.take().is_some() {
            cx.notify();
        }
        let window = window.to_owned();
        let target = id.to_owned();
        let timer = cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(rule.hover_delay_ms.min(5000)))
                .await;
            this.update(cx, |b, cx| {
                if b.gesture.is_none()
                    && b.menu.is_none()
                    && b.projection(&window).is_ok_and(|s| {
                        s.groups
                            .iter()
                            .any(|g| g.overlay.is_some() && g.tabs.contains(&target))
                    })
                {
                    b.strip_action(&window, target, rule.hover, true, cx);
                }
            })
            .ok();
        });
        self.hover = Some((id.into(), timer));
    }

    pub(super) fn leave_tab(&mut self, id: &str, cx: &mut Context<Self>) {
        // GPUI can deliver the new tab's enter before the previous tab's exit.
        if self.hover.as_ref().is_some_and(|(target, _)| target != id) {
            return;
        }
        self.leave_preview(cx);
    }

    fn leave_preview(&mut self, cx: &mut Context<Self>) {
        self.hover = None;
        if let Some(p) = self.preview.as_ref().filter(|p| !p.sticky && !p.inside) {
            let timer = cx.spawn(async move |this, cx| {
                cx.background_executor()
                    .timer(Duration::from_millis(180))
                    .await;
                this.update(cx, |b, cx| {
                    b.clear_preview();
                    cx.notify();
                })
                .ok();
            });
            self.hover = Some((p.id.clone(), timer));
        }
    }

    fn preview_pointer(&mut self, inside: bool, cx: &mut Context<Self>) {
        let Some(p) = &mut self.preview else { return };
        if p.sticky || p.inside == inside {
            return;
        }
        p.inside = inside;
        if inside {
            self.hover = None;
        } else {
            self.leave_preview(cx);
        }
    }
}

impl PanelWindow {
    // Occluding editors own their GPUI hitboxes. Track the whole overlay during
    // capture, so crossing into a nested control never counts as leaving it.
    fn preview_input(&self, area: Rect, strip: Rect) -> impl IntoElement + use<> {
        let model = self.panels.clone();
        let window = self.id.clone();
        canvas(
            |_, _, _| (),
            move |_, _, w, _| {
                let track = model.clone();
                let owner = window.clone();
                w.on_mouse_event(move |e: &MouseMoveEvent, phase, _, cx| {
                    if phase.capture()
                        && track
                            .read(cx)
                            .preview
                            .as_ref()
                            .is_some_and(|p| p.window == owner && !p.sticky)
                    {
                        let inside = Shape::Square.contains(area, e.position.into());
                        track.update(cx, |b, cx| b.preview_pointer(inside, cx));
                    }
                });
                let exit = model.clone();
                let owner = window.clone();
                w.on_mouse_event(move |_: &MouseExitEvent, phase, _, cx| {
                    if phase.capture() && exit.read(cx).preview(&owner).is_some() {
                        exit.update(cx, |b, cx| b.preview_pointer(false, cx));
                    }
                });
                w.on_mouse_event(move |e: &MouseDownEvent, phase, _, cx| {
                    if !phase.capture() || model.read(cx).preview(&window).is_none() {
                        return;
                    }
                    let point = Position::from(e.position);
                    model.update(cx, |b, cx| {
                        if Shape::Square.contains(area, point) {
                            b.hover = None;
                            if let Some(p) = &mut b.preview {
                                p.sticky = true;
                            }
                        } else if !Shape::Square.contains(strip, point) {
                            b.clear_preview();
                            cx.notify();
                        }
                    });
                });
            },
        )
        .absolute()
        .inset_0()
    }

    pub(super) fn overlay(
        &self,
        scene: &Projection,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<AnyElement> {
        let b = self.panels.read(cx);
        let id = b.preview(&self.id)?.to_owned();
        let rail = scene.groups.iter().find(|g| g.tabs.contains(&id))?;
        let rect = rail.overlay?;
        let mut style = b.style(rail, &id);
        style.header.position = HeaderPosition::Top;
        style.header.height = 40.;
        let frame = body(rect, &style);
        let area = screen_rect(rect);
        let label = b.title(&id);
        let group = Group {
            active: id.clone(),
            rect,
            tabs: vec![id.clone()],
            floating: true,
            collapsed: None,
            collapsible: false,
            overlay: None,
        };
        let bar = div()
            .flex()
            .items_center()
            .h(px(style.header_height() as f32))
            .map(|bar| header::with_separator(bar, &style.header, b.theme()))
            .px_1()
            .child(div().truncate().flex_1().px_2().child(label.clone()))
            .child(
                self.button(
                    b,
                    b.t("Pin open"),
                    Request::Command(Command::Expand {
                        id: id.clone(),
                        select: true,
                    }),
                )
                .flex_shrink_0(),
            )
            .child(
                self.button(b, "×".into(), Request::ClosePreview)
                    .aria_label(b.t("Close preview"))
                    .flex_shrink_0(),
            );
        let base = box_at(area).id("panel-preview").occlude();
        let surface = material::surface(base, b, &group, &style);
        let content = self.panel_content(&id, frame, style, window, cx);
        let local = Rect {
            x: frame.x - area.x,
            y: frame.y - area.y,
            ..frame
        };
        let strip = screen_rect(rail.rect);
        Some(
            surface
                .child(self.preview_input(area, strip))
                .child(bar)
                .child(
                    box_at(local)
                        .id(format!("body-{id}"))
                        .role(Role::TabPanel)
                        .aria_label(label)
                        .overflow_hidden()
                        .child(content),
                )
                .into_any_element(),
        )
    }
}
