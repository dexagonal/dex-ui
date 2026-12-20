import XCTest

@MainActor
final class SignalLabUITests: XCTestCase {
    func testSignalAcrossViews() {
        let app = XCUIApplication()
        app.launch()
        let switcher = app.buttons["switch-library"]
        if switcher.waitForExistence(timeout: 3) { switcher.tap() }
        let preset = app.buttons["preset-2"]
        XCTAssertTrue(preset.waitForExistence(timeout: 8))
        preset.tap()
        let scope = app.buttons["switch-scope"]
        if scope.exists { scope.tap() }
        XCTAssertEqual(app.staticTexts["signal-name"].label, "Copper wire")
        if scope.exists {
            app.buttons["switch-controls"].tap()
            XCTAssertTrue(app.sliders.firstMatch.waitForExistence(timeout: 3))
            app.sliders.firstMatch.adjust(toNormalizedSliderPosition: 0.9)
            scope.tap()
            XCTAssertEqual(app.staticTexts["signal-name"].label, "Custom")
            app.buttons["switch-notes"].tap()
            let text = app.textViews.firstMatch
            text.tap()
            text.typeText("Signal sample")
            app.buttons["switch-scope"].tap()
            app.buttons["switch-notes"].tap()
            XCTAssertTrue((text.value as? String)?.contains("Signal sample") == true)
        }
    }
}
