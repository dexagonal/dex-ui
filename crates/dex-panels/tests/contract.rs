use dex_panels::*;
use serde_json::{Value, json};

const TRACE: &str = include_str!("fixtures/trace.json");

#[test]
fn shared_collapse_trace() {
    compare_trace(
        include_str!("fixtures/collapse.json"),
        "collapse-expected.json",
    )
}

#[test]
fn shared_copy_trace() {
    compare_trace(include_str!("fixtures/copies.json"), "copies-expected.json")
}

fn start() -> (Layout, Catalog) {
    let t: Value = serde_json::from_str(TRACE).unwrap();
    (
        serde_json::from_value(t["start"].clone()).unwrap(),
        serde_json::from_value(t["catalog"].clone()).unwrap(),
    )
}
fn command(json: Value) -> Command {
    serde_json::from_value(json).unwrap()
}

#[test]
fn shared_trace() {
    compare_trace(TRACE, "expected.json")
}

fn compare_trace(trace: &str, filename: &str) {
    let t: Value = serde_json::from_str(trace).unwrap();
    let (mut s, c): (Layout, Catalog) = (
        serde_json::from_value(t["start"].clone()).unwrap(),
        serde_json::from_value(t["catalog"].clone()).unwrap(),
    );
    let mut snapshots = vec![];
    for step in t["steps"].as_array().unwrap() {
        let cmd = command(step["command"].clone());
        let next = s.apply(&cmd, &c);
        if step["error"].is_string() {
            assert_eq!(json!(next.unwrap_err()), step["error"], "{step}");
        } else {
            s = next.unwrap();
            if step["focus"].is_string() {
                assert_eq!(s.focus, step["focus"], "{step}");
            }
            if step["order"].is_string() {
                let order = s
                    .windows
                    .iter()
                    .map(|w| w.panels().join(""))
                    .collect::<Vec<_>>()
                    .join("/");
                assert_eq!(order, step["order"], "{step}");
            }
            s.validate(&c).unwrap();
        }
        let projection = s
            .project(
                "main",
                Viewport {
                    width: 997.,
                    height: 661.,
                    gap: 9.,
                    compact: false,
                },
                &c,
            )
            .unwrap();
        snapshots.push(json!({"layout":s,"projection":projection}));
    }
    // The TypeScript tests replay the same trace against these full snapshots.
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(filename);
    if std::env::var_os("DEX_UPDATE_GOLDEN").is_some() {
        std::fs::write(&path, serde_json::to_string(&snapshots).unwrap() + "\n").unwrap();
    }
    let golden: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert_eq!(json!(snapshots), golden)
}

#[test]
fn copy_permissions_check_imports_and_protect_live_views() {
    let (layout, mut rules) = start();
    rules.get_mut("a").unwrap().clone_tab = true;
    let saved = layout
        .apply(&Command::Clone { id: "a".into() }, &rules)
        .unwrap();
    let mut store = PanelStore::new(saved.clone(), rules.clone()).unwrap();
    rules.get_mut("a").unwrap().clone_tab = false;
    rules.get_mut("a").unwrap().movable = false;
    store.configure(rules.clone()).unwrap();
    assert!(!store.policy("a.2").unwrap().movable);
    let close = Edit::Run(Command::CloseCopy { id: "a.2".into() });
    store.dispatch(&close, store.revision()).unwrap();
    assert!(store.layout().copies.is_empty());
    assert_eq!(saved.validate_import(&rules), Err(Error::CloneDisabled));
    let restore = Command::Restore { layout: saved };
    assert_eq!(
        store.layout().apply(&restore, &rules),
        Err(Error::CloneDisabled)
    );
}

#[test]
fn long_view_ids_and_reserved_suffixes_remain_unique() {
    let long = "x".repeat(96);
    let reserved = format!("{}.2", &long[..92]);
    let rules = Catalog::from([
        (
            long.clone(),
            Policy {
                split: true,
                clone_tab: true,
                ..Default::default()
            },
        ),
        (reserved.clone(), Policy::default()),
    ]);
    let mut state = Layout::new(
        Node::Stack {
            tabs: vec![long.clone(), reserved.clone()],
            active: long.clone(),
        },
        &long,
    );
    for _ in 0..32 {
        state = state
            .apply(
                &Command::Split {
                    id: state.focus.clone(),
                    axis: Axis::Y,
                },
                &rules,
            )
            .unwrap();
        assert_ne!(state.focus, reserved);
        assert_eq!(state.source(&state.focus), long);
    }
    let next = Command::Split {
        id: state.focus.clone(),
        axis: Axis::X,
    };
    assert_eq!(state.apply(&next, &rules), Err(Error::Invalid));
    assert!(
        state
            .apply(
                &Command::Clone {
                    id: state.focus.clone()
                },
                &rules
            )
            .is_ok()
    );
}

#[test]
fn permissions_are_separate_and_rejections_are_atomic() {
    let (s, mut c) = start();
    let before = s.clone();
    let place = |drag| {
        command(
            json!({"type":"place","id":"b","window":"main","zone":"stack","target":"c","drag":drag}),
        )
    };
    c.get_mut("b").unwrap().drag = false;
    assert_eq!(s.apply(&place(true), &c), Err(Error::DragDisabled));
    assert!(s.apply(&place(false), &c).is_ok());
    let p = c.get_mut("b").unwrap();
    p.resize = false;
    p.transfer = false;
    p.float = false;
    for (cmd, err) in [
        (
            json!({"type":"extract","window":"aux","id":"b"}),
            Error::TransferDisabled,
        ),
        (
            json!({"type":"resize","window":"main","path":"","ratio":0.4}),
            Error::ResizeDisabled,
        ),
        (
            json!({"type":"float","id":"b","frame":{"x":0,"y":0,"w":1,"h":1}}),
            Error::FloatDisabled,
        ),
    ] {
        assert_eq!(s.apply(&command(cmd), &c), Err(err));
    }
    c.get_mut("b").unwrap().movable = false;
    assert_eq!(s.apply(&place(false), &c), Err(Error::Locked));
    assert!(s.apply(&Command::Focus { id: "b".into() }, &c).is_ok());
    assert_eq!(s, before);
}

#[test]
fn invalid_snapshots_are_not_accepted() {
    let (s, c) = start();
    let mut x = s.clone();
    x.version = 2;
    assert_eq!(x.validate(&c), Err(Error::Version));
    x = s.clone();
    x.windows.push(x.windows[0].clone());
    assert_eq!(x.validate(&c), Err(Error::Duplicate));
    x = s.clone();
    x.windows[0].root = Some(Node::stack("a"));
    assert_eq!(x.validate(&c), Err(Error::Missing));
    assert_eq!(
        s.apply(
            &Command::Resize {
                window: MAIN.into(),
                path: "".into(),
                ratio: f64::NAN
            },
            &c
        ),
        Err(Error::Invalid)
    );
}

#[test]
fn emergency_return_and_empty_main() {
    let (mut s, mut c) = start();
    for id in ["a", "b", "c", "d"] {
        s = s
            .apply(
                &Command::Extract {
                    id: id.into(),
                    window: format!("w-{id}"),
                },
                &c,
            )
            .unwrap();
    }
    assert!(s.windows[0].root.is_none());
    c.get_mut("a").unwrap().transfer = false;
    assert_eq!(s.apply(&Command::Gather, &c), Err(Error::TransferDisabled));
    s = s
        .apply(
            &Command::Recover {
                window: "w-a".into(),
            },
            &c,
        )
        .unwrap();
    assert_eq!(s.owner("a").unwrap().id, MAIN);
    assert_eq!(
        s.apply(
            &Command::Recover {
                window: "w-a".into()
            },
            &c
        ),
        Err(Error::UnknownWindow)
    );
    s.apply(&Command::Gather, &c).unwrap().validate(&c).unwrap();
}

#[test]
fn projections_preserve_preference_and_share_edges() {
    let (s, c) = start();
    let project = |width| {
        s.project(
            MAIN,
            Viewport {
                width,
                height: 600.,
                gap: 8.,
                compact: false,
            },
            &c,
        )
        .unwrap()
    };
    let wide = project(1000.);
    let small = project(335.);
    assert!(small.compact);
    assert_eq!(small.groups[0].tabs.len(), 4);
    assert_eq!(wide.groups[0].rect.w, 595.);
    assert_eq!(wide.groups[1].rect.x, 603.);
    assert_eq!(wide, project(1000.));
    for n in 344..1200 {
        let p = project(n as f64);
        assert!(p.groups.iter().all(|g| g.rect.w >= 168.));
        assert_eq!(p.groups[1].rect.x + p.groups[1].rect.w, n as f64);
    }
}

#[test]
fn long_move_sequence_preserves_membership() {
    let (mut s, c) = start();
    let mut seed = 971u32;
    let mut pick = |n| {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 8) as usize % n
    };
    let names = ["a", "b", "c", "d"];
    for _ in 0..1500 {
        let id = names[pick(4)].to_string();
        let other = names[pick(4)];
        let cmd = match pick(8) {
            0 => Command::Gather,
            1 => Command::Extract {
                id,
                window: format!("w{}", pick(4)),
            },
            2 => Command::Float {
                id,
                frame: Rect {
                    x: 0.,
                    y: 0.,
                    w: 0.4,
                    h: 0.4,
                },
                drag: false,
            },
            _ => Command::Place {
                id,
                window: s.owner(other).unwrap().id.clone(),
                target: Some(other.into()),
                zone: [
                    Zone::Left,
                    Zone::Bottom,
                    Zone::Right,
                    Zone::Stack,
                    Zone::After,
                ][pick(5)],
                drag: true,
            },
        };
        if let Ok(next) = s.apply(&cmd, &c) {
            s = next;
        }
        s.validate(&c).unwrap();
    }
}

#[test]
fn closing_at_depth_limit_preserves_every_panel() {
    let ids = (0..64).map(|i| format!("p{i}")).collect::<Vec<_>>();
    let catalog = ids
        .iter()
        .map(|id| (id.clone(), Policy::default()))
        .collect();
    let mut layout = Layout::new(Node::stack("p0"), "p1");
    for id in &ids[1..] {
        layout.windows.push(Surface {
            id: id.to_owned(),
            root: Some(Node::stack(id)),
            floats: vec![],
        });
    }
    let recovered = layout.apply(&Command::Gather, &catalog).unwrap();
    assert_eq!(recovered.windows[0].panels(), ids);
    assert_eq!(recovered.focus, "p1");
}

#[test]
fn cannot_refloat_to_resize_a_fixed_panel() {
    let (layout, mut c) = start();
    let mut frame = Rect {
        x: 0.,
        y: 0.,
        w: 0.6,
        h: 0.5,
    };
    let float = |frame| Command::Float {
        id: "a".into(),
        frame,
        drag: false,
    };
    let moved = layout.apply(&float(frame), &c).unwrap();
    c.get_mut("a").unwrap().resize = false;
    frame.w = 0.25;
    assert_eq!(moved.apply(&float(frame), &c), Err(Error::Target));
}

fn linked_grid() -> (Layout, Catalog, Viewport) {
    let (_, mut rules) = start();
    let row = |a: &str, b: &str| Node::Split {
        first: Box::new(Node::stack(a)),
        second: Box::new(Node::stack(b)),
        axis: Axis::X,
        ratio: 0.3,
        link: Some("grid".into()),
        collapsed: None,
    };
    let viewport = Viewport {
        width: 997.,
        height: 661.,
        gap: 9.,
        compact: false,
    };
    rules.get_mut("c").unwrap().min_width = 360.;
    let initial = Layout::new(Node::split(Axis::Y, 0.5, row("a", "b"), row("c", "d")), "a");
    (initial, rules, viewport)
}

#[test]
fn linked_rows_align_on_first_projection_despite_different_minima() {
    let (layout, rules, viewport) = linked_grid();
    let result = layout.project(MAIN, viewport, &rules).unwrap();
    assert_eq!(result.dividers[1].offset, 360.);
    assert_eq!(result.dividers[1].offset, result.dividers[2].offset);
}

#[test]
fn locked_collapsed_row_blocks_linked_resize_but_allows_expansion() {
    let (initial, mut rules, viewport) = linked_grid();
    let folded = initial
        .apply(&Command::Collapse { id: "a".into() }, &rules)
        .unwrap();
    assert!(folded.project(MAIN, viewport, &rules).unwrap().dividers[2].enabled);
    rules.get_mut("b").unwrap().resize = false;
    let scene = folded.project(MAIN, viewport, &rules).unwrap();
    assert_eq!(scene.dividers[1].offset, 44.);
    assert_eq!(scene.dividers[1].toggle.as_deref(), Some("a"));
    assert!(!scene.dividers[2].enabled);
    assert_eq!(scene.dividers[2].toggle, None);
    assert_eq!(scene.dividers[2].offset, 360.);
    let drag = Command::Resize {
        window: MAIN.into(),
        path: "1".into(),
        ratio: 0.5,
    };
    assert_eq!(folded.apply(&drag, &rules), Err(Error::ResizeDisabled));
    let expanded = folded
        .apply(
            &Command::Expand {
                id: "a".into(),
                select: false,
            },
            &rules,
        )
        .unwrap();
    assert_eq!(
        expanded.project(MAIN, viewport, &rules).unwrap().dividers[1].offset,
        360.
    );
}

#[test]
fn rejected_and_preview_only_actions_leave_both_history_stacks_untouched() {
    let (initial, rules) = start();
    let mut store = PanelStore::new(initial.clone(), rules.clone())
        .unwrap()
        .with_history_limit(2);
    let extract = Edit::Run(Command::Extract {
        id: "a".into(),
        window: "aux".into(),
    });
    let next = store.preview(&extract, 0).unwrap();
    assert_eq!(store.layout(), &initial);
    assert!(!store.can_undo());
    store.dispatch(&extract, 0).unwrap();
    assert_eq!(store.layout(), &next);
    assert_eq!(store.dispatch(&extract, 0), Err(Error::Stale));
    store.dispatch(&Edit::Undo, 1).unwrap();
    assert_eq!(store.layout(), &initial);
    assert!(store.can_redo());
    store.dispatch(&Edit::Redo, 2).unwrap();
    assert_eq!(store.layout(), &next);
    store.configure(rules).unwrap();
    assert!(!store.can_undo());
    assert_eq!(store.dispatch(&Edit::Undo, 4), Err(Error::Target));
    assert_eq!(store.revision(), 4);
}

#[test]
fn align_unlinked_splits_across_distinct_origins() {
    let rules = ["a", "b", "c", "d", "e"]
        .map(|id| (id.into(), Policy::default()))
        .into();
    let top = Node::split(Axis::X, 0.615, Node::stack("a"), Node::stack("b"));
    let nested = Node::split(Axis::X, 0.65, Node::stack("d"), Node::stack("e"));
    let bottom = Node::split(Axis::X, 0.24, Node::stack("c"), nested);
    let doc = Layout::new(Node::split(Axis::Y, 0.5, top, bottom), "a");
    let bounds = Viewport {
        width: 1010.,
        height: 800.,
        gap: 10.,
        compact: false,
    };
    let p = doc.project(MAIN, bounds, &rules).unwrap();
    let target = p.dividers.iter().find(|d| d.path == "0").unwrap();
    let d = p.dividers.iter().find(|d| d.path == "11").unwrap();
    let delta = target.rect.x - d.rect.x;
    let guides = d.guides(&p.dividers);
    let ratio = d.aligned_ratio(delta + 3., &guides);
    let after = doc
        .apply(
            &Command::Resize {
                window: MAIN.into(),
                path: d.path.clone(),
                ratio,
            },
            &rules,
        )
        .unwrap()
        .project(MAIN, bounds, &rules)
        .unwrap();
    assert_eq!(
        after
            .dividers
            .iter()
            .find(|d| d.path == "11")
            .unwrap()
            .rect
            .x,
        target.rect.x
    );
    assert_ne!(d.aligned_ratio(delta - 6., &guides), ratio);
    assert_eq!(d.aligned_ratio(1e4, &guides), d.high / d.span);
    assert_eq!(d.aligned_ratio(-1e4, &guides), d.low / d.span);
}
