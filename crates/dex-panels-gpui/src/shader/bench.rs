use super::*;
use crate::MaterialKind;
use dex_panels::Group;
use std::time::Instant;

#[test]
#[ignore = "manual GPU timing including dispatch, readback and frame creation"]
fn benchmark_backdrop() {
    let gpu = Gpu::open(&Shader::aurora().0).expect("WGSL background");
    let bounds = Rect {
        x: 0.,
        y: 0.,
        w: 1440.,
        h: 900.,
    };
    let scene = Projection {
        compact: false,
        dividers: vec![],
        groups: (0..4)
            .map(|i| Group {
                rect: Rect {
                    x: (i % 2) as f64 * 724.,
                    y: (i / 2) as f64 * 454.,
                    w: 716.,
                    h: 446.,
                },
                tabs: vec![i.to_string()],
                active: i.to_string(),
                floating: false,
                collapsed: None,
                collapsible: false,
                overlay: None,
            })
            .collect(),
    };
    for kind in [MaterialKind::Solid, MaterialKind::Glass] {
        let mut a = Appearance::default();
        a.defaults.material.kind = kind;
        a.defaults.shape = Shape::Continuous([24.; 4]);
        let mut samples = Vec::new();
        for i in 0..220 {
            let start = Instant::now();
            let frame = gpu
                .draw(&params(
                    &scene,
                    bounds,
                    |g| a.resolve(g, &g.active),
                    i as f32 / 24.,
                ))
                .unwrap();
            std::hint::black_box(frame);
            if i >= 20 {
                samples.push(start.elapsed().as_secs_f64() * 1000.);
            }
        }
        samples.sort_by(f64::total_cmp);
        eprintln!(
            "{kind:?}: {} samples, median {:.3}ms, p95 {:.3}ms, mean {:.3}ms",
            samples.len(),
            samples[100],
            samples[190],
            samples.iter().sum::<f64>() / samples.len() as f64
        );
    }
}
