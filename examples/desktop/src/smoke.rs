//! Exercise real application windows using GPUI's input dispatch and native renderer.
//! DEX_SMOKE isolates this run from the user's saved data.
use super::*;
use dex_panels::{Command, Rect};
use dex_panels_gpui::{Metrics, Position};
use gpui::{
    AnyWindowHandle, AsyncApp, Entity, Keystroke, MouseButton, MouseDownEvent, MouseMoveEvent,
    MouseUpEvent, PlatformInput, point, px, size,
};
use std::path::PathBuf;
use std::time::Duration;

struct Probe {
    board: Entity<Panels>,
    model: Lab,
    directory: PathBuf,
}
type XY = (f64, f64);
enum Mouse {
    Down,
    Double,
    Move,
    Hover,
    Up,
}

impl Probe {
    fn host(&self, id: &str, cx: &App) -> AnyWindowHandle {
        self.board.read(cx).window(id).expect("native host")
    }
    fn metrics(&self, id: &str, cx: &App) -> Metrics {
        self.board.read(cx).metrics(id).unwrap()
    }
    fn rect(&self, panel: &str, cx: &App) -> Rect {
        let b = self.board.read(cx);
        let id = &b.layout().owner(panel).unwrap().id;
        let mut r = b
            .projection(id)
            .unwrap()
            .groups
            .into_iter()
            .find(|g| g.active == panel)
            .unwrap()
            .rect;
        r.x += 12.;
        r.y += 60.;
        r
    }
    fn capture(&self, id: &str, name: &str, cx: &mut App) {
        self.host(id, cx)
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                // X11 presents through WGPU but has no GPUI offscreen readback.
                // The Linux job checks the release window through Xvfb instead.
                #[cfg(target_os = "linux")]
                eprintln!("{name} · {:?}", window.viewport_size());
                #[cfg(not(target_os = "linux"))]
                {
                    let image = window.render_to_image().expect("offscreen renderer");
                    eprintln!("{name} · {} × {}", image.width(), image.height());
                    image
                        .save(self.directory.join(format!("{name}.png")))
                        .unwrap();
                }
            })
            .unwrap();
    }
    // Sample the real composited frame with the shader and edge lighting on.
    // X11 has no offscreen readback and is covered by the interaction tests.
    #[cfg(not(target_os = "linux"))]
    fn check_cutouts(&self, cx: &mut App) {
        let left = self.rect("library", cx);
        let scope = self.rect("scope", cx);
        let width = self.metrics("main", cx).width;
        self.host("main", cx)
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                let image = window.render_to_image().expect("offscreen renderer");
                let scale = image.width() as f64 / width;
                let pixel =
                    |x: f64, y: f64| image.get_pixel((x * scale) as u32, (y * scale) as u32).0;
                let canvas = pixel(4., 15.);
                for (x, y) in [
                    (left.x + 1., left.y + 1.),
                    (left.x + 1., left.y + left.h - 2.),
                    (scope.x + scope.w - 2., scope.y + 1.),
                    (scope.x + 1., scope.y + scope.h - 2.),
                ] {
                    let edge = pixel(x, y);
                    // Allow the soft outer glow but catch a rectangular inset or shader.
                    assert!(
                        edge.iter().zip(canvas).all(|(v, c)| v.abs_diff(c) < 26),
                        "Panel cutout at {x},{y}: {edge:?}, canvas {canvas:?}"
                    );
                }
            })
            .unwrap();
    }

    #[cfg(not(target_os = "linux"))]
    fn check_header_separators(&self, visible: bool, cx: &mut App) {
        let scope = self.rect("scope", cx);
        let spectrum = self.rect("spectrum", cx);
        let width = self.metrics("main", cx).width;
        self.host("main", cx)
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                let image = window.render_to_image().expect("offscreen renderer");
                let scale = image.width() as f64 / width;
                let green = |x: f64, y: f64| {
                    let [r, g, b, _] = image.get_pixel((x * scale) as u32, (y * scale) as u32).0;
                    g > 230 && r < 30 && b < 30
                };
                // Sample inside each rule and on both sides of it.
                for (panel, y) in [
                    (scope, scope.y + 2. + 48. - 3.),
                    (spectrum, spectrum.y + spectrum.h - 1. - 48. + 3.),
                ] {
                    let x = panel.x + panel.w / 2.;
                    assert_eq!(green(x, y), visible, "separator at {x},{y}");
                    assert!(!green(x, y - 5.) && !green(x, y + 5.));
                }
            })
            .unwrap();
    }

    fn dispatch_key(&self, id: &str, key: &'static str, cx: &mut App) -> bool {
        self.host(id, cx)
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                window.dispatch_keystroke(Keystroke::parse(key).unwrap(), cx)
            })
            .unwrap()
    }
    fn key(&self, id: &str, key: &'static str, cx: &mut App) {
        assert!(self.dispatch_key(id, key, cx), "unhandled {key}");
    }
    fn mouse(&self, id: &str, p: XY, kind: Mouse, cx: &mut App) {
        self.host(id, cx)
            .update(cx, |_, window, cx| {
                window.draw(cx).clear(cx);
                let position = point(px(p.0 as f32), px(p.1 as f32));
                let button = MouseButton::Left;
                let event = match kind {
                    Mouse::Down | Mouse::Double => {
                        window.dispatch_event(
                            PlatformInput::MouseMove(MouseMoveEvent {
                                position,
                                ..Default::default()
                            }),
                            cx,
                        );
                        PlatformInput::MouseDown(MouseDownEvent {
                            button,
                            position,
                            click_count: if matches!(kind, Mouse::Double) { 2 } else { 1 },
                            ..Default::default()
                        })
                    }
                    Mouse::Move | Mouse::Hover => PlatformInput::MouseMove(MouseMoveEvent {
                        position,
                        pressed_button: matches!(kind, Mouse::Move).then_some(button),
                        ..Default::default()
                    }),
                    Mouse::Up => PlatformInput::MouseUp(MouseUpEvent {
                        button,
                        position,
                        click_count: 1,
                        ..Default::default()
                    }),
                };
                window.dispatch_event(event, cx);
            })
            .unwrap();
    }
    fn drag(&self, window: &str, from: XY, to: XY, cx: &mut App) {
        self.mouse(window, from, Mouse::Down, cx);
        self.mouse(window, to, Mouse::Move, cx);
        self.mouse(window, to, Mouse::Up, cx);
    }
    fn edit(&self, command: Command, cx: &mut App) {
        self.board
            .update(cx, |b, cx| b.dispatch(command, cx).unwrap());
    }
    fn watch_active_tab(&self, cx: &mut App) -> Rc<std::cell::Cell<bool>> {
        let seen = Rc::new(std::cell::Cell::new(false));
        let flag = seen.clone();
        let mut style = appearance::aurora();
        let draw = style.component.take().expect("custom component");
        style.component = Some(Rc::new(move |part, child| {
            if part.part == dex_panels_gpui::Part::Tab && part.id == "notes" && part.selected {
                flag.set(true);
            }
            draw(part, child)
        }));
        self.board.update(cx, |b, cx| b.set_appearance(style, cx));
        seen
    }

    fn styled_tabs(&self, cx: &mut App) {
        let group = self.rect("spectrum", cx);
        let bottom = group.y + group.h - 24.;
        for (x, id) in [(180., "notes"), (55., "spectrum")] {
            let at = (group.x + x, bottom);
            self.mouse("main", at, Mouse::Down, cx);
            self.mouse("main", at, Mouse::Up, cx);
            assert_eq!(self.board.read(cx).layout().focus, id);
        }
        self.edit(Command::Focus { id: "scope".into() }, cx);
    }
    fn basic_input(&self, cx: &mut App) {
        self.capture("main", "Desktop", cx);
        let p = (125., 334.);
        self.mouse("main", p, Mouse::Down, cx);
        self.mouse("main", p, Mouse::Up, cx);
        assert_eq!(self.model.signal.get().index, 2, "library selection");
        let controls = self.rect("controls", cx);
        self.drag(
            "main",
            (controls.x + 58., controls.y + 104.),
            (controls.x + controls.w * 0.8, controls.y + 104.),
            cx,
        );
        assert!(
            self.model.signal.get().params[0] > 500.,
            "frequency slider {:?}",
            self.model.signal.get()
        );
        let d = self.board.read(cx).projection("main").unwrap().dividers[0].clone();
        self.drag("main", (d.rect.x + 18., 200.), (d.rect.x + 68., 200.), cx);
        let now = self.board.read(cx).projection("main").unwrap().dividers[0].offset;
        assert!(now > d.offset + 25., "split resize {now} vs {}", d.offset);
        self.key("main", "alt-shift-z", cx);
        assert_eq!(
            self.board.read(cx).projection("main").unwrap().dividers[0].offset,
            d.offset
        );
        self.edit(Command::Focus { id: "scope".into() }, cx);
        let before = self.rect("scope", cx);
        self.key("main", "alt-shift-r", cx);
        self.key("main", "down", cx);
        self.key("main", "escape", cx);
        let after = self.rect("scope", cx);
        assert!(
            after.h > before.h && after.w == before.w,
            "resize the closest split"
        );
        self.key("main", "alt-shift-z", cx);
        eprintln!("Verified native preset, slider, separator, targeted resize and keyboard undo.");
    }
    fn groups(&self, cx: &mut App) {
        let divider = |path: &str, cx: &mut App| {
            let rect = self
                .board
                .read(cx)
                .projection("main")
                .unwrap()
                .dividers
                .into_iter()
                .find(|d| d.path == path)
                .unwrap()
                .rect;
            let point = (rect.x + 12. + rect.w / 2., rect.y + 60. + rect.h / 2.);
            for kind in [Mouse::Down, Mouse::Up, Mouse::Double, Mouse::Up] {
                self.mouse("main", point, kind, cx);
            }
        };
        let width = self.rect("controls", cx).w;
        divider("1", cx);
        assert_eq!(self.rect("controls", cx).w, 44.);
        self.edit(Command::Focus { id: "notes".into() }, cx);
        let height = self.rect("notes", cx).h;
        self.key("main", "alt-shift-h", cx);
        assert_eq!(self.rect("notes", cx).h, 44.);
        self.capture("main", "Desktop collapsed groups", cx);
        self.key("main", "alt-shift-z", cx);
        assert_eq!(self.rect("notes", cx).h, height);
        self.key("main", "alt-shift-y", cx);
        self.key("main", "alt-shift-h", cx);
        assert_eq!(self.rect("notes", cx).h, height);
        divider("10", cx);
        let strip = self.rect("notes", cx);
        assert_eq!(strip.h, 44.);
        let first = (strip.x + 28., strip.y + 22.);
        self.mouse("main", first, Mouse::Down, cx);
        self.mouse("main", first, Mouse::Up, cx);
        assert_eq!(self.rect("spectrum", cx).h, height);
        assert_eq!(self.board.read(cx).layout().focus, "spectrum");
        divider("1", cx);
        assert_eq!(self.rect("controls", cx).w, width);
        self.edit(Command::Focus { id: "scope".into() }, cx);
        eprintln!("Verified native group collapse, history, divider gestures and tab activation.");
    }

    fn preview_hover(&self, cx: &mut App) -> XY {
        let mut style = appearance::aurora();
        style.defaults.collapse.hover_delay_ms = 80;
        self.board.update(cx, |b, cx| b.set_appearance(style, cx));
        self.edit(
            Command::Focus {
                id: "spectrum".into(),
            },
            cx,
        );
        self.key("main", "alt-shift-h", cx);
        let strip = self.rect("spectrum", cx);
        let notes = (strip.x + 56., strip.y + 22.);
        self.mouse("main", notes, Mouse::Hover, cx);
        assert!(self.board.read(cx).preview("main").is_none());
        notes
    }

    async fn wait_for_preview(&self, cx: &AsyncApp) {
        // The hover timer starts on the foreground executor. A software-rendered
        // frame can delay it, so wait for the real transition before moving in.
        let start = std::time::Instant::now();
        while cx.update(|cx| self.board.read(cx).preview("main").is_none()) {
            assert!(
                start.elapsed() < Duration::from_secs(2),
                "hover preview did not open"
            );
            cx.background_executor()
                .timer(Duration::from_millis(20))
                .await;
        }
        eprintln!("Hover preview appeared after {:?}", start.elapsed());
    }

    fn switch_preview(&self, notes: XY, target: &str, cx: &mut App) {
        let point = if target == "notes" {
            notes
        } else {
            (notes.0 - 36., notes.1)
        };
        self.mouse("main", point, Mouse::Hover, cx);
        assert_eq!(
            self.board.read(cx).preview("main"),
            None,
            "stale preview while hovering {target}"
        );
    }

    fn enter_preview(&self, cx: &mut App) -> XY {
        let board = self.board.read(cx);
        assert_eq!(board.preview("main"), Some("notes"));
        let rect = board
            .projection("main")
            .unwrap()
            .groups
            .into_iter()
            .find(|g| g.active == "spectrum")
            .unwrap()
            .overlay
            .unwrap();
        let editor = (rect.x + 12. + rect.w / 2., rect.y + 60. + rect.h / 2.);
        self.mouse("main", editor, Mouse::Hover, cx);
        editor
    }

    fn edit_preview(&self, editor: XY, cx: &mut App) {
        assert_eq!(self.board.read(cx).preview("main"), Some("notes"));
        self.mouse("main", editor, Mouse::Down, cx);
        self.mouse("main", editor, Mouse::Up, cx);
        self.mouse("main", (18., 24.), Mouse::Hover, cx);
        let view = self.model.editors.borrow()["notes"].clone();
        self.host("main", cx)
            .update(cx, |_, window, cx| {
                view.update(cx, |input, cx| {
                    input.replace_all("Preview draft", window, cx)
                });
            })
            .unwrap();
    }

    fn preview_input(&self, notes: XY, cx: &mut App) {
        let layout = self.board.read(cx).layout().clone();
        assert_eq!(layout.focus, "spectrum");
        assert_eq!(self.board.read(cx).preview("main"), Some("notes"));
        self.capture("main", "Desktop preview", cx);
        self.key("main", "escape", cx);
        let click = |cx: &mut App| {
            self.mouse("main", notes, Mouse::Down, cx);
            self.mouse("main", notes, Mouse::Up, cx);
        };
        assert!(self.board.read(cx).preview("main").is_none());
        click(cx);
        assert_eq!(self.board.read(cx).preview("main"), Some("notes"));
        assert_eq!(
            self.model.editors.borrow()["notes"]
                .read(cx)
                .value()
                .as_ref(),
            "Preview draft"
        );
        click(cx);
        assert!(self.board.read(cx).preview("main").is_none());
        click(cx);
        assert_eq!(self.board.read(cx).layout(), &layout);
        self.key("main", "alt-shift-h", cx);
        assert!(self.board.read(cx).preview("main").is_none());
        assert_eq!(self.board.read(cx).layout().focus, "notes");
        assert!(self.rect("notes", cx).h > 44.);
        self.key("main", "alt-shift-z", cx);
        assert_eq!(self.board.read(cx).layout(), &layout);
        self.key("main", "alt-shift-h", cx);
        self.edit(Command::Focus { id: "scope".into() }, cx);
        self.board
            .update(cx, |b, cx| b.set_appearance(Default::default(), cx));
        eprintln!("Verified native hover, preview, dismissal, pin and undo.");
    }

    fn copies(&self, cx: &mut App) {
        self.edit(Command::Focus { id: "notes".into() }, cx);
        self.key("main", "alt-shift-l", cx);
        self.key("main", "alt-shift-d", cx);
        self.key("main", "alt-shift-c", cx);
        let b = self.board.read(cx);
        assert_eq!(b.layout().focus, "notes.4");
        assert_eq!(b.layout().source("notes.4"), "notes");
        assert_eq!(b.layout().copies.len(), 3);
        self.capture("main", "Desktop split and clone", cx);
        let editor = self.model.editors.borrow()["notes.4"].clone();
        self.host("main", cx)
            .update(cx, |_, window, cx| {
                editor.update(cx, |input, cx| input.replace_all("One draft", window, cx));
            })
            .unwrap();
    }
    fn close_copies(&self, cx: &mut App) {
        self.key("main", "alt-shift-x", cx);
        assert_eq!(self.board.read(cx).layout().focus, "notes.3");
        self.key("main", "alt-shift-z", cx);
        assert_eq!(self.board.read(cx).layout().focus, "notes.4");
        self.key("main", "alt-shift-y", cx);
        for key in ["alt-shift-p", "end", "up", "space", "s", "enter"] {
            self.key("main", key, cx);
        }
        let board = self.board.read(cx);
        assert!(!board.catalog()["notes"].split);
        assert!(board.catalog()["notes"].clone_tab);
        assert!(board.catalog()["scope"].split);
        assert!(!self.dispatch_key("main", "alt-shift-l", cx));
        for key in ["space", "c", "enter"] {
            self.key("main", key, cx);
        }
        assert!(self.board.read(cx).catalog()["notes"].split);
        assert!(!self.board.read(cx).catalog()["notes"].clone_tab);
        assert!(!self.dispatch_key("main", "alt-shift-c", cx));
        self.key("main", "space", cx);
        self.key("main", "escape", cx);
        for id in ["notes.3", "notes.2"] {
            self.edit(Command::CloseCopy { id: id.into() }, cx);
        }
        let b = self.board.read(cx);
        assert!(b.layout().copies.is_empty());
        let editors = self.model.editors.borrow();
        assert_eq!(editors.len(), 1);
        assert_eq!(editors["notes"].read(cx).value().as_ref(), "One draft");
        drop(editors);
        self.edit(
            Command::Focus {
                id: "spectrum".into(),
            },
            cx,
        );
        eprintln!("Verified split, nested split, clone, shared draft, undo, redo and close.");
    }
    fn menu_input(&self, cx: &mut App) {
        self.edit(Command::Focus { id: "scope".into() }, cx);
        for key in ["alt-shift-p", "end", "up", "space", "home", "down", "enter"] {
            self.key("main", key, cx);
        }
        assert!(
            !self.board.read(cx).catalog()["scope"].drag,
            "keyboard permission change"
        );
        self.key("main", "space", cx);
        assert!(self.board.read(cx).catalog()["scope"].drag);
        for key in ["escape", "alt-shift-p", "home", "up", "down", "n"] {
            self.key("main", key, cx);
        }
        self.capture("main", "Desktop panel menu", cx);
        self.key("main", "enter", cx);
        assert_eq!(self.board.read(cx).layout().focus, "spectrum");
        self.key("main", "alt-shift-down", cx);
        assert_eq!(
            self.board.read(cx).layout().focus,
            "controls",
            "skip inactive Notes"
        );
        self.key("main", "alt-shift-up", cx);
        assert_eq!(self.board.read(cx).layout().focus, "spectrum");
        self.key("main", "alt-shift-right", cx);
        assert_eq!(self.board.read(cx).layout().focus, "notes");
        self.key("main", "alt-shift-down", cx);
        self.key("main", "alt-shift-up", cx);
        assert_eq!(
            self.board.read(cx).layout().focus,
            "notes",
            "remember selected tab"
        );
        for key in [
            "alt-shift-left",
            "alt-shift-up",
            "alt-shift-k",
            "home",
            "tab",
            "tab",
            "tab",
            "enter",
            "escape",
            "space",
            "ctrl-shift-space",
            "escape",
        ] {
            self.key("main", key, cx);
        }
        assert_eq!(self.board.read(cx).keys()["nextPane"], "ctrl-shift-space");
        self.key("main", "ctrl-shift-space", cx);
        assert_eq!(self.board.read(cx).layout().focus, "spectrum");
        for key in ["alt-shift-k", "end", "enter", "escape", "alt-shift-up"] {
            self.key("main", key, cx);
        }
        assert_eq!(self.board.read(cx).keys()["nextPane"], "alt-shift-down");
        assert_eq!(self.board.read(cx).layout().focus, "scope");
        eprintln!("Verified native panel menu, permissions, focus order and shortcut recording.");
    }
    fn cycle_floats(&self, cx: &mut App) {
        for id in ["scope", "controls"] {
            self.edit(Command::Focus { id: id.into() }, cx);
            self.key("main", "alt-shift-f", cx);
        }
        self.edit(
            Command::Focus {
                id: "library".into(),
            },
            cx,
        );
        for (key, order) in [
            (
                "alt-shift-right",
                ["spectrum", "notes", "controls", "scope", "library"],
            ),
            (
                "alt-shift-left",
                ["scope", "controls", "notes", "spectrum", "library"],
            ),
        ] {
            for id in order {
                self.key("main", key, cx);
                assert_eq!(self.board.read(cx).layout().focus, id);
            }
        }
        self.key("main", "alt-shift-z", cx);
        self.key("main", "alt-shift-z", cx);
        eprintln!("Verified keyboard traversal through tabs and raised floats in both directions.");
    }
    fn local_move(&self, cx: &mut App) {
        let s = self.rect("scope", cx);
        let from = (s.x + s.w * 0.53, s.y + 19.);
        let to = (132., 340.);
        self.mouse("main", from, Mouse::Down, cx);
        self.mouse("main", to, Mouse::Move, cx);
        self.capture("main", "Desktop drag", cx);
        self.mouse("main", to, Mouse::Up, cx);
        let p = self.board.read(cx).projection("main").unwrap();
        assert_eq!(p.groups.len(), 3, "blank title-bar drag");
        assert_eq!(p.groups[0].tabs, ["library", "scope"]);
        self.key("main", "alt-shift-f", cx);
        let before = self.rect("scope", cx);
        self.key("main", "alt-shift-r", cx);
        self.key("main", "right", cx);
        self.key("main", "escape", cx);
        let r = self.rect("scope", cx);
        assert!(r.w > before.w, "resize float with keyboard");
        assert_eq!(self.board.read(cx).layout().windows[0].floats.len(), 1);
        self.drag(
            "main",
            (r.x + r.w * 0.6, r.y + 17.),
            (r.x + r.w * 0.6 + 72., r.y + 92.),
            cx,
        );
        let shifted = self.rect("scope", cx);
        assert!(shifted.x > r.x + 40. && shifted.y > r.y + 40., "move float");
        let corner = (shifted.x + shifted.w - 8., shifted.y + shifted.h - 8.);
        self.drag("main", corner, (corner.0 + 42., corner.1 + 27.), cx);
        assert!(self.rect("scope", cx).w > shifted.w + 30., "resize float");
        self.key("main", "alt-shift-f", cx);
        assert!(self.board.read(cx).layout().windows[0].floats.is_empty());
        self.edit(
            Command::Restore {
                layout: data::studio(),
            },
            cx,
        );
        self.key("main", "alt-shift-k", cx);
        self.capture("main", "Desktop shortcuts", cx);
        self.key("main", "escape", cx);
        self.key("main", "alt-shift-w", cx);
        eprintln!(
            "Verified title bar, stacked tabs, floating frame, docking and extract shortcut."
        );
    }
    fn edit_draft(&self, cx: &mut App) {
        assert_eq!(self.board.read(cx).layout().windows.len(), 2);
        self.key("window-2", "alt-shift-down", cx);
        assert_eq!(self.board.read(cx).layout().focus, "library");
        self.key("main", "alt-shift-up", cx);
        assert_eq!(self.board.read(cx).layout().focus, "scope");
        assert_eq!(
            self.board.read(cx).layout().owner("scope").unwrap().id,
            "window-2"
        );
        eprintln!("Verified native pane focus round trip across windows.");
        self.edit(Command::Focus { id: "notes".into() }, cx);
        self.capture("main", "Desktop editor", cx);
        let editor = self.model.editors.borrow()["notes"].clone();
        self.host("main", cx)
            .update(cx, |_, window, cx| {
                editor.update(cx, |input, cx| {
                    input.replace_all("Unsent signal note", window, cx)
                });
                window.resize(size(px(708.), px(480.)));
            })
            .unwrap()
    }
    fn cross(&self, source: &str, dest: &str, id: &str, over: &str, cx: &mut App) {
        let a = self.metrics(source, cx);
        let b = self.metrics(dest, cx);
        let from = self.rect(id, cx);
        let to = self.rect(over, cx);
        let area = [0.5, 0.12, 0.88, 0.04, 0.96]
            .into_iter()
            .flat_map(|x| {
                [0.5, 0.18, 0.84].map(|y| Position {
                    x: b.origin.x + to.x + to.w * x,
                    y: b.origin.y + to.y + to.h * y,
                })
            })
            .find(|q| !a.contains(*q))
            .unwrap_or_else(|| panic!("no exposed target {a:?} {b:?}"));
        let local = area - a.origin;
        let start = (from.x + from.w * 0.60, from.y + 18.);
        let end = (local.x, local.y);
        eprintln!("Drag {source} {id} {start:?} to {dest} {over} {end:?}");
        self.mouse(source, start, Mouse::Down, cx);
        self.mouse(source, end, Mouse::Move, cx);
        self.capture(
            dest,
            if source == "main" {
                "Desktop incoming"
            } else {
                "Desktop between windows"
            },
            cx,
        );
        self.mouse(source, end, Mouse::Up, cx);
        assert_eq!(self.board.read(cx).layout().owner(id).unwrap().id, dest);
    }
    fn handoff(&self, cx: &mut App) {
        self.cross("main", "window-2", "notes", "scope", cx);
        self.capture("window-2", "Desktop secondary", cx);
        self.check_draft(cx);
        let panel = self.rect("controls", cx);
        let from = (panel.x + 42., panel.y + 18.);
        let to = (-58., 210.);
        self.board.update(cx, |b, cx| {
            assert!(b.can_tear_off("controls"));
            b.set_tear_off("controls", false, cx).unwrap();
            assert!(!b.can_tear_off("controls"));
        });
        self.drag("main", from, to, cx);
        assert!(!self.board.read(cx).busy());
        self.board
            .update(cx, |b, cx| b.set_tear_off("controls", true, cx).unwrap());
        self.mouse("main", from, Mouse::Down, cx);
        self.mouse("main", to, Mouse::Move, cx);
        self.key("main", "escape", cx);
        self.mouse("main", to, Mouse::Up, cx);
        assert!(!self.board.read(cx).busy());
        assert_eq!(self.board.read(cx).layout().windows.len(), 2);
        self.mouse("main", from, Mouse::Down, cx);
        self.mouse("main", to, Mouse::Move, cx);
        self.capture("main", "Desktop tear-off", cx);
        self.mouse("main", to, Mouse::Up, cx);
        assert!(self.board.read(cx).busy());
    }
    fn prepare_source(&self, cx: &mut App) {
        let board = self.board.read(cx);
        assert_eq!(board.layout().owner("controls").unwrap().id, "window-3");
        let source = self.metrics("main", cx);
        let target = self.metrics("window-3", cx);
        let drop = source.origin + Position { x: -58., y: 210. };
        let grab = target.origin + Position { x: 54., y: 78. };
        eprintln!(
            "Verified native tear-off placement: drop {drop:?}, grab {grab:?}, frame {target:?}"
        );
        assert!((drop.y - grab.y).abs() <= 2., "grab height changed");
        assert!(grab.x >= drop.x - 2., "grab shifted unexpectedly left");
        self.capture("window-3", "Desktop torn off", cx);
        self.host("window-3", cx)
            .update(cx, |_, window, _| window.resize(size(px(540.), px(385.))))
            .unwrap();
    }
    fn between_popouts(&self, cx: &mut App) {
        self.cross("window-3", "window-2", "controls", "notes", cx);
        assert!(self.board.read(cx).window("window-3").is_none());
        self.check_draft(cx);
        let mut rules = self.board.read(cx).catalog().clone();
        rules.get_mut("controls").unwrap().transfer = false;
        self.board.update(cx, |b, cx| {
            b.configure(rules, cx).unwrap();
            assert!(b.dispatch(Command::Gather, cx).is_err());
        });
        self.host("window-2", cx)
            .update(cx, |_, w, _| w.remove_window())
            .unwrap();
    }
    fn check_draft(&self, cx: &App) {
        let editor = self.model.editors.borrow();
        assert_eq!(
            editor["notes"].read(cx).value().as_ref(),
            "Unsent signal note"
        );
    }
    fn floating_tear_off(&self, cx: &mut App) {
        self.key("main", "alt-shift-f", cx);
        let r = self.rect("scope", cx);
        assert_eq!(self.board.read(cx).layout().windows[0].floats.len(), 1);
        let m = self.metrics("main", cx);
        let from = (r.x + r.w * 0.62, r.y + 20.);
        let outside = (m.width + 90., 310.);
        self.drag("main", from, outside, cx);
        assert!(self.board.read(cx).busy());
    }
    fn undo_tear_off(&self, cx: &mut App) {
        let board = self.board.read(cx);
        assert_eq!(board.layout().owner("scope").unwrap().id, "window-4");
        assert!(board.layout().windows[0].floats.is_empty());
        self.key("window-4", "alt-shift-z", cx);
        let board = self.board.read(cx);
        assert!(board.window("window-4").is_none());
        assert_eq!(board.layout().windows[0].floats[0].id, "scope");
        self.check_draft(cx);
    }
    fn tear_off_copy(&self, cx: &mut App) {
        self.edit(
            Command::Restore {
                layout: data::studio(),
            },
            cx,
        );
        self.edit(Command::Focus { id: "notes".into() }, cx);
        self.key("main", "alt-shift-l", cx);
        let r = self.rect("notes.2", cx);
        let outside = (self.metrics("main", cx).width + 90., 310.);
        self.drag("main", (r.x + 42., r.y + 18.), outside, cx);
        assert!(self.board.read(cx).busy());
    }
    fn copies_in_popout(&self, cx: &mut App) {
        let b = self.board.read(cx);
        let window = b.layout().owner("notes.2").unwrap().id.clone();
        assert_ne!(window, "main");
        assert_eq!(b.layout().owner("notes").unwrap().id, "main");
        self.key(&window, "alt-shift-d", cx);
        self.key(&window, "alt-shift-c", cx);
        let b = self.board.read(cx);
        assert_eq!(b.layout().owner("notes.4").unwrap().id, window);
        assert_eq!(b.layout().source("notes.4"), "notes");
        self.capture(&window, "Desktop detached copies", cx);
        for _ in 0..3 {
            self.key(&window, "alt-shift-x", cx);
        }
        let b = self.board.read(cx);
        assert!(b.window(&window).is_none());
        assert_eq!(b.layout().focus, "notes");
        assert!(b.layout().copies.is_empty());
        self.check_draft(cx);
        eprintln!(
            "Verified tear-off of a copy, split and clone in that window, and closing its last view."
        );
        self.key("main", "alt-shift-z", cx);
        assert!(self.board.read(cx).busy());
    }
    fn reopened_copy(&self, cx: &mut App) {
        let b = self.board.read(cx);
        let id = b.layout().focus.clone();
        let window = b.layout().owner(&id).unwrap().id.clone();
        assert_ne!(window, "main");
        assert_eq!(b.layout().source(&id), "notes");
        self.capture(&window, "Desktop reopened copy", cx);
        assert!(self.model.editors.borrow().contains_key(&id));
        self.key(&window, "alt-shift-y", cx);
        assert!(self.board.read(cx).window(&window).is_none());
        self.check_draft(cx);
        eprintln!("Verified undo and redo of closing the only copy in a detached window.");
    }
    fn recovered(&self, cx: &mut App) {
        let b = self.board.read(cx);
        assert_eq!(b.layout().windows.len(), 1);
        assert_eq!(b.layout().windows[0].panels().len(), 5);
        assert!(b.window("window-2").is_none());
        self.check_draft(cx);
        self.board.update(cx, |b, cx| {
            let mut rules = b.catalog().clone();
            rules.get_mut("controls").unwrap().transfer = true;
            b.configure(rules, cx).unwrap();
            b.set_dark(true, cx);
        });
        self.edit(
            Command::Restore {
                layout: data::studio(),
            },
            cx,
        );
        self.host("main", cx)
            .update(cx, |_, window, _| window.resize(size(px(1280.), px(804.))))
            .unwrap();
    }
}
async fn frame(cx: &AsyncApp) {
    cx.background_executor()
        .timer(Duration::from_millis(260))
        .await;
}
pub fn verify(board: Entity<Panels>, model: Lab, directory: PathBuf, cx: &mut App) {
    let test = Probe {
        board,
        model,
        directory,
    };
    cx.spawn(async move|cx|{
        frame(cx).await;
        let original=cx.update(|cx|test.board.read(cx).layout().clone());
        let seen = cx.update(|cx|test.watch_active_tab(cx));
        for _ in 0..4 { frame(cx).await; }
        cx.update(|cx|test.capture("main","Desktop Aurora",cx));
        frame(cx).await;
        cx.update(|cx|{
            test.capture("main","Desktop Aurora later",cx);
            #[cfg(not(target_os = "linux"))]
            test.check_cutouts(cx);
            assert!(!seen.get());
            test.edit(Command::Focus { id: "notes".into() }, cx);
        });
        frame(cx).await;
        assert!(seen.get(), "An animated background must still refresh the selected tab");
        cx.update(|cx|test.edit(Command::Focus { id: "spectrum".into() }, cx));
        frame(cx).await;
        cx.update(|cx|{
            test.styled_tabs(cx);
        });
        #[cfg(not(target_os = "linux"))]
        for visible in [true, false] {
            let mut style = appearance::aurora();
            assert!(!style.defaults.header.separator.visible);
            style.defaults.header.separator.visible = visible;
            style.defaults.header.separator.color = Some(0x00ff00);
            style.defaults.header.separator.thickness = 6.;
            cx.update(|cx| test.board.update(cx, |b, cx| b.set_appearance(style, cx)));
            frame(cx).await;
            cx.update(|cx| test.check_header_separators(visible, cx));
        }
        cx.update(|cx|{
            test.board.update(cx,|b,cx|b.set_appearance(appearance::paper(),cx));
        });
        frame(cx).await;
        cx.update(|cx|{
            test.capture("main","Desktop Paper",cx);
            test.board.update(cx,|b,cx|b.set_appearance(Default::default(),cx));
            assert_eq!(test.board.read(cx).layout(),&original);
        });
        frame(cx).await;
        cx.update(|cx|test.basic_input(cx));
        frame(cx).await;
        cx.update(|cx|test.groups(cx));
        frame(cx).await;
        let notes = cx.update(|cx|test.preview_hover(cx));
        test.wait_for_preview(cx).await;
        for target in ["spectrum", "notes"] {
            cx.update(|cx| test.switch_preview(notes,target,cx));
            test.wait_for_preview(cx).await;
            cx.update(|cx| assert_eq!(test.board.read(cx).preview("main"), Some(target)));
        }
        let editor = cx.update(|cx|test.enter_preview(cx));
        frame(cx).await;
        cx.update(|cx|test.edit_preview(editor,cx));
        frame(cx).await;
        cx.update(|cx|test.preview_input(notes,cx));
        frame(cx).await;
        cx.update(|cx|test.copies(cx));
        frame(cx).await;
        cx.update(|cx|test.close_copies(cx));
        frame(cx).await;
        cx.update(|cx|test.menu_input(cx));
        cx.update(|cx|test.cycle_floats(cx));
        frame(cx).await;
        cx.update(|cx|test.local_move(cx));
        frame(cx).await;
        cx.update(|cx|test.edit_draft(cx));
        frame(cx).await;
        cx.update(|cx|test.handoff(cx));
        frame(cx).await;
        cx.update(|cx|test.prepare_source(cx));
        frame(cx).await;
        cx.update(|cx|test.between_popouts(cx));
        frame(cx).await;
        cx.update(|cx|test.recovered(cx));
        frame(cx).await;
        cx.update(|cx|{
            test.capture("main","Desktop dark",cx);
            test.floating_tear_off(cx);
        });
        frame(cx).await;
        cx.update(|cx|test.undo_tear_off(cx));
        frame(cx).await;
        cx.update(|cx|test.tear_off_copy(cx));
        frame(cx).await;
        cx.update(|cx|test.copies_in_popout(cx));
        frame(cx).await;
        cx.update(|cx| {
            test.reopened_copy(cx);
            std::fs::write(test.directory.join("passed.txt"), "All native interactions passed.\n")
                .expect("record completed smoke run");
            eprintln!("Passed native tear-off, floating title, undo, cross-window drag, policy enforcement and draft recovery.");
            cx.quit();
        })
    }).detach();
}
