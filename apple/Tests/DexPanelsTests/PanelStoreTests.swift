import XCTest

@testable import DexPanels

final class PanelStoreTests: XCTestCase {
    let source = Data(
        #"{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"#
            .utf8)
    @MainActor func testCopiesSharePermissionsAndSurviveHistoryAndReload() throws {
        var rules = PanelPolicy()
        rules.split = true
        rules.clone = true
        let panels = [Panel("a", title: "A", icon: "star", policy: rules), Panel("b", title: "B", icon: "plus")]
        let store = try PanelStore(panels: panels, layout: source)
        XCTAssertFalse(store.allows(.closeCopy, for: "a"))
        XCTAssertFalse(store.allows(.splitBelow, for: "b"))
        XCTAssertNil(store.clone("b"))
        XCTAssertEqual(store.lastError, .rejected("cloneDisabled"))
        XCTAssertEqual(store.split("a", axis: .x), "a.2")
        XCTAssertEqual(store.split("a.2", axis: .y), "a.3")
        XCTAssertEqual(store.clone("a.3"), "a.4")
        XCTAssertEqual(store.order, ["a", "a.2", "a.3", "a.4", "b"])
        XCTAssertEqual(store.panel("a.4")?.title, "A · 4")
        XCTAssertEqual(store.panel("a.4")?.icon, "star")
        XCTAssertEqual(store.source("a.4"), "a")
        XCTAssertEqual(store.policies.count, 2)
        XCTAssertEqual(store.project(CGSize(width: 960, height: 700), gap: 12)?.groups.count, 3)
        let saved = try store.snapshot()
        let reloaded = try PanelStore(panels: panels, layout: saved)
        XCTAssertEqual(reloaded.order, store.order)
        XCTAssertEqual(reloaded.focus, "a.4")
        reloaded.closeCopy("a.4")
        XCTAssertNil(reloaded.panel("a.4"))
        XCTAssertEqual(reloaded.focus, "a.3")
        reloaded.undo()
        XCTAssertEqual(reloaded.panel("a.4")?.source, "a")
        reloaded.redo()
        XCTAssertEqual(reloaded.order, ["a", "a.2", "a.3", "b"])
        try reloaded.restore(source)
        XCTAssertEqual(reloaded.panels.count, 2)
        try reloaded.restore(saved)
        XCTAssertEqual(reloaded.order, store.order)
        rules.clone = false
        try reloaded.configure(["a": rules])
        XCTAssertFalse(reloaded.allows(.clone, for: "a.4"))
        XCTAssertTrue(reloaded.allows(.closeCopy, for: "a.4"))
        XCTAssertTrue(reloaded.allows(.splitRight, for: "a.4"))
        XCTAssertNil(reloaded.clone("a.4"))
        XCTAssertEqual(reloaded.lastError, .rejected("cloneDisabled"))
        XCTAssertEqual(reloaded.split("a.4", axis: .x), "a.5")
        rules.split = false
        rules.clone = true
        try reloaded.configure(["a": rules])
        XCTAssertNil(reloaded.split("a.5", axis: .y))
        XCTAssertEqual(reloaded.lastError, .rejected("splitDisabled"))
        XCTAssertNotNil(reloaded.clone("a.5"))
        XCTAssertThrowsError(try PanelStore(panels: reloaded.registered, layout: saved))
    }

    @MainActor func testCollapsedGroupsSurviveHistoryRestorationAndCompactProjection() throws {
        var rules = PanelPolicy()
        rules.split = true
        let panels = [Panel("a", title: "A", icon: "star", policy: rules), Panel("b", title: "B", icon: "plus")]
        let size = CGSize(width: 940, height: 680)
        XCTAssertEqual(PanelBindings().values[.toggleGroup]?.title, "⌥⇧H")
        for axis in [PanelAxis.x, .y] {
            let store = try PanelStore(panels: panels, layout: source)
            XCTAssertEqual(store.split("a", axis: axis), "a.2")
            let before = try XCTUnwrap(store.project(size, gap: 12)?.groups.first)
            store.collapse("b")
            XCTAssertEqual(store.focus, "a")
            let rail = try XCTUnwrap(store.project(size, gap: 12)?.groups.first)
            XCTAssertEqual(rail.tabs, ["a", "b"])
            XCTAssertEqual(rail.collapsed, axis.rawValue)
            XCTAssertEqual(axis == .x ? rail.rect.w : rail.rect.h, 44)
            store.undo()
            XCTAssertEqual(store.project(size, gap: 12)?.groups.first, before)
            store.redo()
            let restored = try PanelStore(panels: panels, layout: store.snapshot())
            XCTAssertEqual(restored.project(CGSize(width: 120, height: 90), gap: 12)?.compact, true)
            XCTAssertEqual(restored.project(size, gap: 12)?.groups.first, rail)
            restored.expand("b")
            XCTAssertEqual(restored.project(size, gap: 12)?.groups.first, before)
            restored.undo()
            restored.expand("b", select: true)
            XCTAssertEqual(restored.focus, "b")
            XCTAssertEqual(restored.project(size, gap: 12)?.groups.first?.rect, before.rect)
        }
    }

    @MainActor func testDockAndRestore() throws {
        let panels = [Panel("a", title: "A", icon: "star"), Panel("b", title: "B", icon: "plus")]
        let store = try PanelStore(panels: panels, layout: source)
        store.move("b", to: "a", edge: .right)
        XCTAssertEqual(store.focus, "b")
        XCTAssertEqual(store.project(CGSize(width: 750, height: 500), gap: 12)?.groups.count, 2)
        XCTAssertEqual(store.project(CGSize(width: 300, height: 500), gap: 12)?.groups.count, 1)
        store.step("b", by: -1)
        let restored = try PanelStore(panels: panels, layout: store.snapshot())
        XCTAssertEqual(restored.order, ["b", "a"])
        XCTAssertEqual(restored.focus, "b")
        store.undo()
        store.undo()
        XCTAssertEqual(store.focus, "a")
    }
    @MainActor func testPolicy() throws {
        var policy = PanelPolicy()
        policy.drag = false
        let store = try PanelStore(
            panels: [
                Panel("a", title: "A", icon: "star", policy: policy), Panel("b", title: "B", icon: "plus"),
            ], layout: source)
        store.move("a", to: "b", edge: .top, drag: true)
        XCTAssertEqual(store.lastError, .rejected("dragDisabled"))
        store.move("a", to: "b", edge: .top)
        XCTAssertNil(store.lastError)
    }

    @MainActor private func makeStore() throws -> PanelStore {
        try PanelStore(
            panels: [Panel("a", title: "A", icon: "star"), Panel("b", title: "B", icon: "plus")], layout: source
        )
    }

    @MainActor func testFloatResizeDockUndoAndRedo() throws {
        let store = try makeStore()
        store.float("b")
        XCTAssertNotNil(store.floating("b"))
        let frame = CGRect(x: 0.11, y: 0.07, width: 0.48, height: 0.42)
        store.setFrame("b", frame: frame, drag: true)
        XCTAssertEqual(store.floating("b"), frame)
        store.dock("b")
        XCTAssertNil(store.floating("b"))
        store.undo()
        XCTAssertEqual(store.floating("b"), frame)
        store.redo()
        XCTAssertNil(store.floating("b"))
        store.undo()
        var policy = try XCTUnwrap(store.panel("b")?.policy)
        policy.resize = false
        try store.configure(["b": policy])
        XCTAssertFalse(store.canRedo)
        XCTAssertFalse(store.canUndo)
        store.setFrame("b", frame: CGRect(x: 0.11, y: 0.07, width: 0.58, height: 0.42))
        XCTAssertEqual(store.lastError, .rejected("resizeDisabled"))
        XCTAssertEqual(store.floating("b"), frame)
    }

    @MainActor func testVisiblePaneOrderAndKeyNames() throws {
        XCTAssertEqual(PanelBindings().values[.nextPane]?.title, "⌥⇧↓")
        let chord = PanelChord("space", modifiers: .controlShift)
        XCTAssertEqual(chord.title, "⌃⇧Space")
        XCTAssertEqual(PanelChord("k", modifiers: .commandShift).title, "⇧⌘K")
        XCTAssertEqual(PanelChord("m", modifiers: .controlOption).title, "⌃⌥M")
        XCTAssertNotNil(chord.shortcut)
        let store = try makeStore()
        let size = CGSize(width: 940, height: 680)
        XCTAssertEqual(store.project(size, gap: 12)?.paneOrder, ["a"])
        store.move("b", to: "a", edge: .right)
        XCTAssertEqual(store.project(size, gap: 12)?.paneOrder, ["a", "b"])
        store.float("b")
        XCTAssertEqual(store.project(size, gap: 12)?.paneOrder, ["a", "b"])
    }

    @MainActor func testBindingValidationAndPersistence() throws {
        let store = try makeStore()
        var keys = PanelBindings()
        keys.values[.next] = keys.values[.previous]
        XCTAssertThrowsError(try store.bind(keys))
        XCTAssertEqual(store.bindings, PanelBindings())
        keys.values[.next] = PanelChord("N", modifiers: .controlOption)
        keys.values[.undo] = nil
        var persisted: PanelBindings?
        store.onPreferences = { b, _ in persisted = b }
        try store.bind(keys)
        XCTAssertEqual(
            try JSONDecoder().decode(PanelBindings.self, from: JSONEncoder().encode(persisted)), keys)
    }

    @MainActor func testPhoneReorderingIsIndependent() throws {
        let store = try makeStore()
        store.reorder("a", to: 1, drag: true)
        XCTAssertEqual(store.order, ["b", "a"])
        let size = CGSize(width: 900, height: 500)
        XCTAssertEqual(store.project(size, gap: 12)?.groups.first?.tabs, ["a", "b"])
        try store.restore(source)
        XCTAssertEqual(store.order, ["a", "b"])
        store.undo()
        XCTAssertEqual(store.order, ["b", "a"])
        store.redo()
        XCTAssertEqual(store.order, ["a", "b"])
        var policy = PanelPolicy()
        policy.drag = false
        try store.configure(["a": policy])
        store.reorder("a", to: 1, drag: true)
        XCTAssertEqual(store.order, ["a", "b"])
        store.step("a", by: 1)
        XCTAssertEqual(store.order, ["b", "a"])
    }

    @MainActor func testReclaimWindowsAndRejectBadRestore() throws {
        let away = Data(
            #"{"version":1,"focus":"b","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a"]},"floats":[]},{"id":"extra","root":{"kind":"stack","active":"b","tabs":["b"]},"floats":[]}]}"#
                .utf8)
        let store = try PanelStore(panels: makeStore().panels, layout: away)
        XCTAssertEqual(store.focus, "b")
        let layout = try JSONSerialization.jsonObject(with: store.layout()) as? [String: Any]
        XCTAssertEqual((layout?["windows"] as? [Any])?.count, 1)
        XCTAssertThrowsError(try store.restore(away))
        XCTAssertEqual(store.revision, 0)
    }

    func testDividerAlignment() {
        let stops: [CGFloat] = [303, 300, 198, 502]
        func snap(_ value: CGFloat) -> CGFloat {
            snappedOffset(value, low: 200, high: 500, stops: stops)
        }
        XCTAssertEqual(snap(302), 303)
        XCTAssertEqual(snap(296), 300)
        XCTAssertEqual(snap(294), 294)
        XCTAssertEqual(snap(155), 200)
        XCTAssertEqual(snap(530), 500)
    }
}
