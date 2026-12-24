#![cfg_attr(all(windows, not(feature = "smoke")), windows_subsystem = "windows")]
mod appearance;
mod data;
mod panels;
mod plot;
#[cfg(feature = "smoke")]
mod smoke;

use data::{Storage, TITLE};
use dex_panels::PanelStore;
use dex_panels_gpui::{Options, Panels};
use gpui::{App, AppContext, KeyBinding, actions};
use gpui_component::{Root, Theme, ThemeMode};
use panels::Lab;
use std::rc::Rc;

actions!(signal_lab, [Quit, CloseWindow]);

fn mode(dark: bool) -> ThemeMode {
    if dark {
        ThemeMode::Dark
    } else {
        ThemeMode::Light
    }
}
fn run(cx: &mut App) {
    gpui_component::init(cx);
    cx.bind_keys([
        KeyBinding::new("cmd-q", Quit, None),
        KeyBinding::new("cmd-w", CloseWindow, None),
        KeyBinding::new("ctrl-w", CloseWindow, None),
    ]);
    cx.on_action(|_: &Quit, cx| cx.quit());
    cx.on_action(|_: &CloseWindow, cx| {
        if let Some(window) = cx.active_window() {
            cx.defer(move |cx| {
                window
                    .update(cx, |_, window, _| window.remove_window())
                    .ok();
            });
        }
    });
    cx.on_window_closed(|cx, _| {
        if cx.windows().is_empty() {
            cx.quit()
        }
    })
    .detach();

    let files = if cfg!(feature = "smoke") && std::env::var_os("DEX_SMOKE").is_some() {
        Storage(None)
    } else {
        Storage::local()
    };
    let config = files.arrangement();
    Theme::change(mode(config.dark), None, cx);
    let model = Lab::new(files.clone());
    let lab = model.clone();
    let mut options = Options::new(
        TITLE,
        data::titles(),
        Rc::new(move |frame, window, cx| lab.render(frame, window, cx)),
    );
    options.icons = [
        ("library", "▦"),
        ("scope", "∿"),
        ("controls", "☷"),
        ("spectrum", "▥"),
        ("notes", "✎"),
    ]
    .map(|(id, icon)| (id.into(), icon.into()))
    .into();
    options.edit_policies = true;
    options.use_dark = config.dark;
    options.keys = config.keys;
    options.tear_off_disabled = config.tear_off_disabled;
    options.presets = data::presets();
    options.appearances = appearance::presets();
    let editors = model.editors.clone();
    options.on_change = Rc::new(move |b| {
        editors
            .borrow_mut()
            .retain(|id, _| id == "notes" || b.layout().copies.contains_key(id));
        files.remember(b);
    });
    // Load views under the host's limits, then apply user preferences to future edits.
    let mut store = PanelStore::new(config.layout, data::catalog()).expect("validated workspace");
    store
        .configure(config.policies)
        .expect("validated policies");
    let panels = Panels::open_with(
        store,
        options,
        |view, window, cx| cx.new(|cx| Root::new(view, window, cx)),
        cx,
    )
    .expect("validated panel options");
    cx.observe(&panels, |board, cx| {
        let next = mode(board.read(cx).dark());
        if Theme::global(cx).mode != next {
            Theme::change(next, None, cx)
        }
    })
    .detach();
    #[cfg(feature = "smoke")]
    if let Some(directory) = std::env::var_os("DEX_SMOKE") {
        smoke::verify(panels, model, directory.into(), cx);
    }
    cx.activate(true)
}

fn main() {
    gpui_platform::application().run(run)
}
