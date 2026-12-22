use crate::data::{KNOBS, NAMES, Signal, Storage};
use crate::plot::{Plots, spectrum};
use dex_panels_gpui::PanelFrame;
use gpui::{
    AnyElement, App, AppContext, Entity, FontWeight, MouseButton, MouseMoveEvent, MouseUpEvent,
    Role, Window, canvas, div, prelude::*, px, rgb,
};
use gpui_component::input::{InputEvent, Textarea, TextareaState};
use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::rc::Rc;

#[derive(Clone)]
pub struct Lab {
    pub signal: Rc<Cell<Signal>>,
    pub editors: Rc<RefCell<BTreeMap<String, Entity<TextareaState>>>>,
    draft: Rc<RefCell<String>>,
    storage: Storage,
    plots: Plots,
    drag: Rc<Cell<Option<SliderDrag>>>,
}

#[derive(Clone, Copy)]
struct SliderDrag {
    index: usize,
    x: f32,
    width: f32,
}

impl Lab {
    pub fn new(storage: Storage) -> Self {
        let signal = storage
            .read::<Signal>("signal.json")
            .filter(Signal::valid)
            .unwrap_or_else(|| Signal::preset(0));
        Self {
            signal: Rc::new(Cell::new(signal)),
            draft: Rc::new(RefCell::new(storage.read("notes.json").unwrap_or_default())),
            storage,
            plots: Plots::new(),
            editors: Default::default(),
            drag: Default::default(),
        }
    }
    fn select(&self, signal: Signal, cx: &mut App) {
        self.signal.set(signal);
        self.storage.save("signal.json", &signal);
        cx.refresh_windows();
    }
    pub fn render(&self, frame: PanelFrame, window: &mut Window, cx: &mut App) -> AnyElement {
        let s = self.signal.get();
        match frame.source.as_str() {
            "library" => self.library(s, &frame),
            "scope" => self.plots.scope(s, &frame),
            "spectrum" => spectrum(s, &frame),
            "controls" => self.controls(s, &frame),
            "notes" => self.notes(s, &frame, window, cx),
            _ => div().into_any_element(),
        }
    }

    fn library(&self, s: Signal, f: &PanelFrame) -> AnyElement {
        let t = f.theme;
        let wide = f.body.w >= 222.;
        let rows = NAMES.into_iter().enumerate().map(|(i, name)| {
            let model = self.clone();
            let item = Signal::preset(i);
            let ink = item.tint(f.dark);
            let selected = item == s;
            let thumb = div()
                .flex_shrink_0()
                .flex()
                .items_center()
                .justify_center()
                .w(px(if wide { 55. } else { 42. }))
                .h(px(42.))
                .p_1()
                .rounded(px(7.))
                .bg(rgb(ink).alpha(0.08))
                .child(self.plots.wave(item, true, f));
            let info = div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap_1()
                .child(
                    div()
                        .truncate()
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(rgb(if selected { ink } else { t.ink }))
                        .child(name),
                )
                .child(
                    div()
                        .text_size(px(12.))
                        .text_color(rgb(t.muted))
                        .child(item.pitch()),
                );
            div()
                .id(("preset", i))
                .focusable()
                .tab_stop(true)
                .role(Role::Button)
                .aria_label(name)
                .h(px(69.))
                .w_full()
                .flex()
                .flex_shrink_0()
                .gap_3()
                .px_2()
                .items_center()
                .cursor_pointer()
                .rounded(px(10.))
                .border_1()
                .border_color(rgb(ink).alpha(if selected { 0.3 } else { 0. }))
                .when(selected, |row| row.bg(rgb(ink).alpha(0.08)))
                .hover(move |style| style.bg(rgb(ink).alpha(0.1)))
                .focus_visible(move |s| s.border_color(rgb(t.accent)))
                .on_click(move |_, _, cx| model.select(item, cx))
                .child(thumb)
                .child(info)
                .when(wide && selected, |row| {
                    row.child(div().text_color(rgb(ink)).child("✓"))
                })
        });
        div()
            .id("presets")
            .size_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap_1()
            .p(px(12.))
            .child(
                div()
                    .px_2()
                    .py_2()
                    .text_size(px(11.))
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(rgb(t.muted))
                    .child("SIGNAL PRESETS"),
            )
            .children(rows)
            .into_any_element()
    }

    fn set_param(&self, index: usize, normalized: f32, cx: &mut App) {
        let (_, min, max, step, _) = KNOBS[index];
        let mut s = self.signal.get();
        let value =
            (min + ((max - min) * normalized.clamp(0., 1.) / step).round() * step).clamp(min, max);
        if s.params[index] != value {
            s.params[index] = value;
            self.signal.set(s);
            cx.refresh_windows();
        }
    }
    fn controls(&self, s: Signal, f: &PanelFrame) -> AnyElement {
        let t = f.theme;
        let color = s.tint(f.dark);
        let edge = if f.body.w < 236. { 14. } else { 20. };
        let x = f.body.x as f32 + edge;
        let w = (f.body.w as f32 - 2. * edge).max(1.);
        let fields = KNOBS
            .into_iter()
            .enumerate()
            .map(|(i, (label, min, max, step, suffix))| {
                let v = s.params[i];
                let percent = (v - min) / (max - min);
                let model = self.clone();
                let key_model = self.clone();
                let caption = div()
                    .flex()
                    .justify_between()
                    .items_center()
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(label)
                    .child(
                        div()
                            .text_size(px(12.))
                            .py_1()
                            .px_2()
                            .rounded_md()
                            .bg(rgb(color).alpha(0.08))
                            .text_color(rgb(color))
                            .child(format!("{v:.0}{suffix}")),
                    );
                let track = div()
                    .w_full()
                    .h(px(5.))
                    .rounded_full()
                    .bg(rgb(t.line))
                    .child(
                        div()
                            .h_full()
                            .rounded_full()
                            .w(gpui::relative(percent))
                            .bg(rgb(color)),
                    );
                let knob = div()
                    .absolute()
                    .left(px((w - 16.) * percent))
                    .size(px(16.))
                    .rounded_full()
                    .bg(rgb(t.surface))
                    .border_2()
                    .border_color(rgb(color))
                    .shadow_sm();
                let slider = div()
                    .id(("slider", i))
                    .role(Role::Slider)
                    .aria_label(label)
                    .aria_numeric_value(v.into())
                    .aria_min_numeric_value(min.into())
                    .aria_max_numeric_value(max.into())
                    .focusable()
                    .tab_stop(true)
                    .relative()
                    .h(px(32.))
                    .w_full()
                    .flex()
                    .items_center()
                    .cursor_pointer()
                    .focus_visible(move |style| style.bg(rgb(t.selection)))
                    .on_mouse_down(MouseButton::Left, move |e, _, cx| {
                        model.drag.set(Some(SliderDrag {
                            index: i,
                            x,
                            width: w,
                        }));
                        model.set_param(i, (f32::from(e.position.x) - x) / w, cx);
                    })
                    .on_key_down(move |e, _, cx| {
                        let delta = match e.keystroke.key.as_str() {
                            "right" | "up" => step,
                            "left" | "down" => -step,
                            _ => return,
                        };
                        key_model.set_param(i, percent + delta / (max - min), cx);
                        key_model
                            .storage
                            .save("signal.json", &key_model.signal.get());
                        cx.stop_propagation();
                    })
                    .child(track)
                    .child(knob);
                let scale = div()
                    .flex()
                    .justify_between()
                    .text_size(px(11.))
                    .text_color(rgb(t.muted))
                    .child(format!("{min:.0}{suffix}"))
                    .child(format!("{max:.0}{suffix}"));
                div()
                    .w_full()
                    .mb(px(if f.body.h < 405. { 12. } else { 28. }))
                    .child(caption)
                    .child(slider)
                    .child(scale)
            });
        let model = self.clone();
        let reset = div()
            .id("reset-signal")
            .role(Role::Button)
            .focusable()
            .tab_stop(true)
            .cursor_pointer()
            .flex()
            .justify_center()
            .items_center()
            .w_full()
            .h(px(38.))
            .border_1()
            .border_color(rgb(t.line))
            .rounded(px(8.))
            .hover(move |style| style.bg(rgb(t.selection)))
            .child("Reset signal")
            .on_click(move |_, _, cx| model.select(Signal::preset(s.index), cx));
        div()
            .id("controls")
            .size_full()
            .overflow_y_scroll()
            .px(px(edge))
            .py(px(20.))
            .children(fields)
            .child(reset)
            .child(self.track())
            .into_any_element()
    }
    fn track(&self) -> AnyElement {
        let model = self.clone();
        canvas(
            |_, _, _| (),
            move |_, _, window, _| {
                let source = model.clone();
                window.on_mouse_event(move |e: &MouseMoveEvent, phase, _, cx| {
                    if phase.capture()
                        && let Some(SliderDrag {
                            index: i,
                            x,
                            width: w,
                        }) = source.drag.get()
                    {
                        if e.pressed_button == Some(MouseButton::Left) {
                            source.set_param(i, (f32::from(e.position.x) - x) / w, cx)
                        } else {
                            source.drag.set(None)
                        }
                    }
                });
                window.on_mouse_event(move |e: &MouseUpEvent, phase, _, cx| {
                    if phase.capture()
                        && e.button == MouseButton::Left
                        && let Some(SliderDrag {
                            index: i,
                            x,
                            width: w,
                        }) = model.drag.take()
                    {
                        model.set_param(i, (f32::from(e.position.x) - x) / w, cx);
                        model.storage.save("signal.json", &model.signal.get());
                    }
                });
            },
        )
        .absolute()
        .size_full()
        .into_any_element()
    }
    fn notes(&self, s: Signal, f: &PanelFrame, window: &mut Window, cx: &mut App) -> AnyElement {
        let t = f.theme;
        let mut editors = self.editors.borrow_mut();
        let state = editors.entry(f.id.clone()).or_insert_with(|| {
            let draft = self.draft.clone();
            let state = cx.new(|cx| {
                TextareaState::new(window, cx)
                    .placeholder("Add a note about this signal.")
                    .default_value(draft.borrow().clone())
            });
            let files = self.storage.clone();
            cx.subscribe(&state, move |input, event: &InputEvent, cx| {
                if matches!(event, InputEvent::Change) {
                    let text = input.read(cx).value().to_string();
                    files.save("notes.json", &text);
                    *draft.borrow_mut() = text;
                    cx.refresh_windows();
                }
            })
            .detach();
            state
        });
        let draft = self.draft.borrow();
        if state.read(cx).value().as_ref() != draft.as_str() {
            state.update(cx, |input, cx| {
                let selections = input.selections();
                let scroll = input.scroll_offset();
                input.set_value(draft.clone(), window, cx);
                input.set_selections(selections, cx);
                input.set_scroll_offset(scroll, cx);
            });
        }
        div()
            .size_full()
            .p_3()
            .flex()
            .flex_col()
            .gap_2()
            .child(div().font_weight(FontWeight::SEMIBOLD).child(s.label()))
            .child(
                Textarea::new(state)
                    .aria_label("Notes")
                    .h(px((f.body.h as f32 - 78.).max(40.))),
            )
            .child(
                div()
                    .text_size(px(11.))
                    .text_color(rgb(t.muted))
                    .child("Stored on this device"),
            )
            .into_any_element()
    }
}
