import XCTest
@testable import DexPanels

final class PanelStoreTests: XCTestCase {
    let source = Data(#"{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"#.utf8)
    @MainActor func testDockAndRestore() throws {
        let panels = [Panel("a",title:"A",icon:"star"),Panel("b",title:"B",icon:"plus")]
        let store = try PanelStore(panels:panels,layout:source)
        store.move("b",to:"a",edge:.right)
        XCTAssertEqual(store.focus,"b")
        XCTAssertEqual(store.project(CGSize(width:750,height:500),gap:12)?.groups.count,2)
        XCTAssertEqual(store.project(CGSize(width:300,height:500),gap:12)?.groups.count,1)
        store.step("b",by:-1)
        let restored = try PanelStore(panels:panels,layout:store.snapshot())
        XCTAssertEqual(restored.order,["b","a"])
        XCTAssertEqual(restored.focus,"b")
        store.undo()
        store.undo()
        XCTAssertEqual(store.focus,"a")
    }
    @MainActor func testPolicy() throws {
        var policy = PanelPolicy()
        policy.drag = false
        let store = try PanelStore(panels:[Panel("a",title:"A",icon:"star",policy:policy),Panel("b",title:"B",icon:"plus")],layout:source)
        store.move("a",to:"b",edge:.top,drag:true)
        XCTAssertEqual(store.lastError,.rejected("dragDisabled"))
        store.move("a",to:"b",edge:.top)
        XCTAssertNil(store.lastError)
    }
}
