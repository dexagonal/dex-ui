import SwiftUI
import XCTest

@testable import DexPanels

final class PanelAppearanceTests: XCTestCase {
    func testStyleCascadeAndAccessibility() {
        let group = PanelGroup(tabs: ["a", "b"], active: "a")
        var appearance = PanelAppearance()
        appearance.defaults.material = PanelMaterial(.glass, opacity: 0.6)
        appearance.workspace = { $0.material.blur = 10 }
        appearance.group = { group, style in
            if group.tabs.count > 1 { style.header.position = .bottom }
        }
        appearance.panels["a"] = {
            $0.material.blur = 0
            $0.header.drag = .handle
            $0.header.height = .infinity
        }
        let style = appearance.resolve(group)
        XCTAssertEqual(style.material.radius, 0)
        XCTAssertEqual(style.material.alpha, 0.6)
        XCTAssertEqual(style.header.extent, 44)
        XCTAssertTrue(style.header.contains(y: 180, height: 200))
        XCTAssertFalse(style.header.contains(y: 10, height: 200))
        XCTAssertFalse(style.header.drag.titleEnabled)
        XCTAssertFalse(style.header.drag.tabsEnabled)
        XCTAssertTrue(style.header.drag.handleEnabled)
        XCTAssertEqual(appearance.resolve(group, id: "b").material.radius, 10)
        appearance.defaults.material.tint = .indigo
        appearance.reducedTransparency = true
        XCTAssertEqual(appearance.resolve(group).material.tint, .indigo)
        XCTAssertEqual(appearance.resolve(group, id: "b").material.alpha, 1)
        XCTAssertEqual(appearance.resolve(group, id: "b").material.radius, 0)
    }

    func testShapesUseTheActualFrameForHitTesting() {
        let rect = CGRect(x: 10, y: 20, width: 120, height: 100)
        let cut = PanelShape.cut([20, 0, 0, 0]).path(in: rect)
        XCTAssertFalse(cut.contains(CGPoint(x: 12, y: 22)))
        XCTAssertTrue(cut.contains(CGPoint(x: 126, y: 22)))
        let polygon = PanelShape.polygon([.zero, CGPoint(x: 1, y: 0), CGPoint(x: 0, y: 1)]).path(in: rect)
        XCTAssertTrue(polygon.contains(CGPoint(x: 30, y: 40)))
        XCTAssertFalse(polygon.contains(CGPoint(x: 100, y: 100)))
        XCTAssertEqual(PanelShape.polygon([]).path(in: rect).boundingRect, rect)
    }
}
