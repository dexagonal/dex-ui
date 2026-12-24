import SwiftUI
import XCTest

@testable import DexPanels

final class PanelAppearanceTests: XCTestCase {
    @MainActor func testSwitchingHoverClearsTheOldPreviewAndIgnoresLateExits() async {
        let preview = StripPreview()
        let slow = PanelCollapse(hover: .overlay, hoverDelay: 5000)
        let fast = PanelCollapse(hover: .overlay, hoverDelay: 0)
        let shown = expectation(description: "Show the newly hovered tab")
        preview.overlay("a", hover: true)
        preview.hoverTab("b", inside: true, rule: slow) { XCTFail("Cancelled hover") }
        XCTAssertNil(preview.id)
        preview.hoverTab("c", inside: true, rule: fast) {
            preview.overlay("c", hover: true)
            shown.fulfill()
        }
        preview.hoverTab("b", inside: false, rule: slow) {}
        await fulfillment(of: [shown], timeout: 2)
        XCTAssertEqual(preview.id, "c")
        preview.hoverTab("d", inside: true, rule: .init()) { XCTFail("Hover is disabled") }
        XCTAssertNil(preview.id)
        preview.overlay("d", hover: false)
        preview.hoverTab("b", inside: true, rule: slow) { XCTFail("Clicked preview is sticky") }
        XCTAssertEqual(preview.id, "d")
        preview.dismiss()
    }

    @MainActor func testSeparatorFollowsTheContentEdgeAndCanHideEvenWhenFocused() throws {
        var line = PanelHeader().separator
        XCTAssertEqual(line.extent, 1)
        XCTAssertNil(line.color)
        line.color = .red
        line.thickness = 4
        for bottom in [false, true] {
            for visible in [true, false] {
                line.visible = visible
                let bar = Color.black.frame(width: 100, height: 44)
                    .panelSeparator(line, bottom: bottom, focusColor: .blue)
                let image = try XCTUnwrap(ImageRenderer(content: bar).cgImage)
                XCTAssertEqual(image.height, visible ? 48 : 44)
                let pixel = try XCTUnwrap(CGContext(
                    data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
                for y in 0..<image.height {
                    pixel.draw(image, in: CGRect(x: -50, y: y + 1 - image.height, width: image.width, height: image.height))
                    let red = pixel.data!.load(as: UInt8.self)
                    XCTAssertEqual(red > 220, visible && (bottom ? y < 4 : y >= 44))
                }
            }
        }
        XCTAssertEqual(HeaderSeparator(thickness: .nan).extent, 1)
        XCTAssertEqual(HeaderSeparator(thickness: 98).extent, 16)
        XCTAssertEqual(HeaderSeparator(thickness: -1).extent, 0)
    }

    @MainActor func testSharedBackgroundFollowsThePanelOutline() throws {
        let layout = #"{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a"]},"floats":[]}]}"#
        let store = try PanelStore(panels: [Panel("a", title: "Alpha", icon: "star")], layout: Data(layout.utf8))
        var theme = PanelTheme()
        theme.canvas = .black
        var design = PanelAppearance()
        design.defaults.header.position = .hidden
        design.defaults.material = PanelMaterial(.translucent, opacity: 0)
        design.background = PanelBackground { _ in Color.red }
        for shape in [PanelShape.round(40), .chamfer(40)] {
            design.defaults.shape = shape
            for clipped in [false, true] {
                design.clipBackgroundToPanels = clipped
                let view = PanelWorkspace(store: store, theme: theme, appearance: design) { _ in Color.clear }
                    .frame(width: 350, height: 480)
                let image = try XCTUnwrap(ImageRenderer(content: view).cgImage)
                let pixel = try XCTUnwrap(CGContext(
                    data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
                func red(_ x: Int, _ y: Int) -> UInt8 {
                    pixel.draw(image, in: CGRect(x: -x, y: y + 1 - image.height, width: image.width, height: image.height))
                    return pixel.data!.load(as: UInt8.self)
                }
                XCTAssertEqual(red(3, 3) < 20, clipped)
                XCTAssertGreaterThan(red(175, 150), 235)
            }
        }
    }

    func testCollapseOptionsUseGroupOrientationAndPanelOverrides() {
        var a = PanelAppearance()
        a.workspace = { $0.collapse.hover = .overlay }
        a.group = { group, style in
            if group.collapsed == .x { style.collapse.tabs = .icons }
        }
        a.panels["b"] = {
            $0.collapse.click = .none
            $0.collapse.hoverDelay = 500
        }
        let group = PanelGroup(tabs: ["a", "b"], active: "a", collapsed: .x)
        XCTAssertEqual(a.resolve(group).collapse, PanelCollapse(tabs: .icons, hover: .overlay))
        XCTAssertEqual(a.resolve(group, id: "b").collapse,
            PanelCollapse(tabs: .icons, click: .none, hover: .overlay, hoverDelay: 500))
        XCTAssertEqual(a.resolve(PanelGroup(tabs: ["a"], active: "a", collapsed: .y)).collapse.tabs, .both)
    }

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
