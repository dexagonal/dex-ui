use dex_panels::*;
use std::hint::black_box;
use std::time::Instant;

fn tree(level: u8, ids: &[String]) -> Node {
    if level == 0 {
        return Node::stack(&ids[0]);
    }
    let (a, b) = ids.split_at(ids.len() / 2);
    let axis = if level % 2 == 1 { Axis::X } else { Axis::Y };
    Node::split(axis, 0.5, tree(level - 1, a), tree(level - 1, b))
}

fn main() {
    let ids: Vec<_> = (0..32).map(|i| format!("tile-{i}")).collect();
    let catalog = ids
        .iter()
        .map(|id| (id.clone(), Policy::default()))
        .collect();
    let layout = Layout::new(tree(5, &ids), &ids[0]);
    let mut times = Vec::with_capacity(10000);
    for i in -1000..10000 {
        let view = Viewport {
            width: 1920. + f64::from(i % 64),
            height: 1080.,
            gap: 8.,
            compact: false,
        };
        let start = Instant::now();
        let scene = layout.project(MAIN, black_box(view), &catalog).unwrap();
        black_box(
            scene
                .groups
                .iter()
                .find(|g| g.rect.zone(1750., 840.).is_some()),
        );
        if i >= 0 {
            times.push(start.elapsed().as_secs_f64() * 1e6)
        }
    }
    times.sort_by(f64::total_cmp);
    println!(
        "32 panels · 10,000 projections with hit test (µs) · p50 {:.3} · p95 {:.3} · p99 {:.3}",
        times[5000], times[9500], times[9900]
    );
    assert!(times[9500] < 2000.);
}
