use dex_panels_gpui::{
    Appearance, CollapsedTabs, Grip, HeaderPosition, Material, MaterialKind, Part, Shader, Shape,
    StripAction, TabStyle,
};
use gpui::{div, linear_color_stop, linear_gradient, prelude::*, px, rgb};
use std::rc::Rc;

pub fn aurora() -> Appearance {
    let mut a = Appearance {
        shader: Some(Shader::aurora()),
        clip_background_to_panels: true,
        background: Some(Rc::new(|_, _, _| {
            div()
                .size_full()
                .bg(linear_gradient(
                    130.,
                    linear_color_stop(rgb(0x171742), 0.),
                    linear_color_stop(rgb(0x6853bd), 1.),
                ))
                .into_any_element()
        })),
        divider_color: Some(0xaca9ff),
        drop_radius: Some(16.),
        component: Some(Rc::new(|ctx, child| {
            if ctx.part == Part::DragHandle {
                div().text_size(px(11.)).child("╱╱").into_any_element()
            } else if ctx.part == Part::Tab && ctx.selected && !ctx.compact {
                let dot = div().rounded_full().size(px(6.)).bg(rgb(ctx.theme.accent));
                if ctx.collapsed.is_some() {
                    return div()
                        .relative()
                        .flex()
                        .items_center()
                        .justify_center()
                        .size(px(32.))
                        .child(child)
                        .child(dot.absolute().top(px(2.)).right(px(2.)))
                        .into_any_element();
                }
                div()
                    .flex()
                    .items_center()
                    .gap(px(5.))
                    .child(dot)
                    .child(child)
                    .into_any_element()
            } else {
                child
            }
        })),
        group: Some(Rc::new(|g, s| {
            if g.tabs.len() > 1 {
                s.header.position = HeaderPosition::Bottom
            }
        })),
        ..Default::default()
    };
    let s = &mut a.defaults;
    s.collapse.tabs = CollapsedTabs::Icons;
    s.collapse.click = StripAction::Overlay;
    s.collapse.hover = StripAction::Overlay;
    s.material = Material {
        kind: MaterialKind::Glass,
        opacity: Some(0.74),
        blur: Some(12.),
        ..Default::default()
    };
    s.shape = Shape::Continuous([18.; 4]);
    s.border.color = Some(0xb8b9fc);
    s.border.glow_color = Some(0x9995ff);
    s.border.inner_glow = 10.;
    s.border.glow = 4.;
    s.border.focus_glow = Some(16.);
    s.border.hover_glow = Some(12.);
    s.border.drag_glow = Some(20.);
    s.header.height = 48.;
    s.header.separator.visible = false;
    s.header.tab_style = TabStyle::Pill;
    s.header.tab_gap = 4.;
    s.header.padding = 8.;
    a.panels.insert(
        "controls".into(),
        Rc::new(|s| {
            s.header.grip = Grip::Right;
            s.material.kind = MaterialKind::Acrylic;
            s.material.opacity = Some(0.8)
        }),
    );
    a.panels.insert(
        "scope".into(),
        Rc::new(|s| {
            s.shape = Shape::Chamfer([0., 20., 0., 20.]);
            s.border.width = 2.;
            s.header.padding = 14.
        }),
    );
    a.panels.insert(
        "library".into(),
        Rc::new(|s| s.shape = Shape::Round([24., 8., 8., 24.])),
    );
    a
}
pub fn paper() -> Appearance {
    let mut a = Appearance::default();
    let s = &mut a.defaults;
    s.collapse.tabs = CollapsedTabs::Labels;
    s.collapse.hover = StripAction::Overlay;
    s.shape = Shape::Square;
    s.header.height = 38.;
    s.header.size = 12.;
    s.header.weight = 700.;
    s.header.font = Some("monospace".into());
    s.header.tab_style = TabStyle::Boxed;
    s.header.grip = Grip::Hidden;
    s.border.width = 2.;
    a
}
pub fn presets() -> Vec<(String, Appearance)> {
    vec![
        ("Use Aurora panels".into(), aurora()),
        ("Use Paper panels".into(), paper()),
        ("Use standard panels".into(), Appearance::default()),
    ]
}
