import XCTest

@MainActor
final class SignalLabUITests: XCTestCase {
    private func start() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["DEX_TEST_PROFILE"] = UUID().uuidString
        app.launch()
        return app
    }

    private func connectKeyboard(_ app: XCUIApplication) {
        // Simulator can consume the first synthesized key when attaching a hardware keyboard.
        // Shift alone changes no panel state. Each actual command is sent exactly once.
        app.typeKey(.shift, modifierFlags: [])
    }

    private func capture(_ name: String, in app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    func testGroupCollapseAndTabActivation() {
        let app = start()
        XCTAssertTrue(app.buttons["actions-scope"].waitForExistence(timeout: 8))
        let collapse = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Collapse group'")).firstMatch
        if !app.buttons["actions-library"].exists {
            app.buttons["actions-scope"].tap()
            XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Split right'"))
                .firstMatch.waitForExistence(timeout: 4))
            XCTAssertFalse(collapse.exists)
            return
        }
        app.buttons["tab-notes"].tap()
        app.buttons["actions-notes"].tap()
        XCTAssertTrue(collapse.waitForExistence(timeout: 4))
        collapse.tap()
        let rail = app.buttons["rail-notes"]
        XCTAssertTrue(rail.waitForExistence(timeout: 4))
        XCTAssertTrue(rail.isSelected)
        XCTAssertFalse(app.buttons["actions-notes"].exists)
        app.terminate()
        app.launch()
        XCTAssertTrue(rail.waitForExistence(timeout: 8))
        app.buttons["rail-spectrum"].tap()
        XCTAssertTrue(app.buttons["actions-spectrum"].waitForExistence(timeout: 4))
        app.buttons["actions-controls"].tap()
        XCTAssertTrue(collapse.waitForExistence(timeout: 4))
        collapse.tap()
        XCTAssertTrue(app.buttons["rail-controls"].waitForExistence(timeout: 4))
        capture("Collapsed side group", in: app)
        connectKeyboard(app)
        app.typeKey("h", modifierFlags: [.alternate, .shift])
        XCTAssertTrue(app.buttons["actions-controls"].waitForExistence(timeout: 4))
        let divider = app.descendants(matching: .any)["divider-10"]
        XCTAssertTrue(divider.waitForExistence(timeout: 4))
        divider.doubleTap()
        let expand = app.buttons["expand-spectrum"]
        XCTAssertTrue(expand.waitForExistence(timeout: 4))
        expand.tap()
        XCTAssertEqual(app.buttons["actions-spectrum"].value as? String, "Focused pane")
    }

    func testOverlayKeepsTheDockUntilPinned() {
        let app = start()
        XCTAssertTrue(app.buttons["actions-scope"].waitForExistence(timeout: 8))
        guard app.buttons["actions-library"].exists else { return }
        app.buttons["panel-style"].tap()
        app.buttons["actions-spectrum"].tap()
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Collapse group'")).firstMatch.tap()
        let notes = app.buttons["rail-notes"]
        XCTAssertTrue(notes.waitForExistence(timeout: 4))
        XCTAssertEqual(notes.label, "Notes")
        XCTAssertLessThanOrEqual(notes.frame.width, 48)
        let scope = app.buttons["actions-scope"].frame
        notes.tap()
        let pin = app.buttons["pin-notes"]
        XCTAssertTrue(pin.waitForExistence(timeout: 4))
        XCTAssertEqual(scope, app.buttons["actions-scope"].frame)
        XCTAssertTrue(app.buttons["rail-spectrum"].isSelected)
        capture("Notes preview", in: app)
        app.buttons["close-preview"].tap()
        XCTAssertTrue(pin.waitForNonExistence(timeout: 4))
        notes.tap()
        pin.tap()
        XCTAssertTrue(app.buttons["actions-notes"].waitForExistence(timeout: 4))
        XCTAssertFalse(notes.exists)
    }

    func testRepeatedPanelCopies() {
        let app = start()
        func button(_ id: String) -> XCUIElement {
            let menu = app.buttons["actions-" + id]
            XCTAssertTrue(menu.wait(for: \.isHittable, toEqual: true, timeout: 8), id)
            return menu
        }
        func choose(_ id: String, _ label: String) {
            button(id).tap()
            let action = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
            XCTAssertTrue(action.waitForExistence(timeout: 4), label)
            action.tap()
        }
        choose("scope", "Split right")
        choose("scope.2", "Split below")
        choose("scope.3", "Clone as tab")
        _ = button("scope.4")
        capture("Nested panel copies", in: app)
        app.terminate()
        app.launch()
        choose("scope.4", "Close copy")
        _ = button("scope.3")
        connectKeyboard(app)
        let modifiers: XCUIElement.KeyModifierFlags = [.alternate, .shift]
        app.typeKey("c", modifierFlags: modifiers)
        _ = button("scope.4")
        app.typeKey("x", modifierFlags: modifiers)
        _ = button("scope.3")
        choose("scope.3", "Close copy")
        _ = button("scope.2")
        app.buttons["settings"].tap()
        let split = app.switches["Split into a new pane"].firstMatch
        XCTAssertTrue(split.waitForExistence(timeout: 5))
        split.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(split.value as? String, "0")
        app.buttons["Done"].firstMatch.tap()
        button("scope.2").tap()
        let close = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Close copy'")).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Split right'")).firstMatch.exists)
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Clone as tab'")).firstMatch.exists)
        close.tap()
        _ = button("scope")
    }

    func testPanelStylesAndActions() {
        let app = start()
        let button = app.buttons["panel-style"]
        XCTAssertTrue(button.waitForExistence(timeout: 8))
        let scope = app.buttons["actions-scope"]
        XCTAssertTrue(scope.wait(for: \.isHittable, toEqual: true, timeout: 8))
        XCTAssertEqual(scope.label, "Panel actions")
        let spectrum = app.buttons["actions-spectrum"]
        let original = spectrum.exists ? spectrum.frame.midY : nil
        button.tap()
        let grip = app.images["grip-scope"]
        XCTAssertTrue(grip.wait(for: \.isHittable, toEqual: true, timeout: 4))
        if let original {
            XCTAssertGreaterThan(spectrum.frame.midY, original + 44)
        }
        capture("Aurora", in: app)
        let theme = app.buttons["Switch theme"]
        XCTAssertEqual(theme.value as? String, "Light")
        theme.tap()
        let dark = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "value == %@", "Dark"), object: theme)
        XCTAssertEqual(XCTWaiter.wait(for: [dark], timeout: 5), .completed)
        XCTAssertTrue(scope.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Aurora dark", in: app)
        scope.tap()
        XCTAssertTrue(app.buttons["Open in sheet"].waitForExistence(timeout: 4))
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.82)).tap()
        button.tap()
        XCTAssertTrue(grip.waitForNonExistence(timeout: 4))
        XCTAssertTrue(scope.wait(for: \.isHittable, toEqual: true, timeout: 4))
        capture("Paper", in: app)
        button.tap()
        XCTAssertEqual(button.label, "Use Aurora panels")
    }

    func testDragFromBlankTitleAndUndo() {
        let app = start()
        let menu = app.buttons["actions-scope"]
        XCTAssertTrue(menu.waitForExistence(timeout: 8))
        let origin = menu.coordinate(withNormalizedOffset: CGVector(dx: -1.6, dy: 0.5))
        let switcher = app.buttons["switch-scope"]
        let library = app.buttons["actions-library"]
        if switcher.exists {
            let controls = app.buttons["switch-controls"]
            let prior = switcher.frame.midX
            origin.press(
                forDuration: 0.18,
                thenDragTo: controls.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)))
            XCTAssertGreaterThan(switcher.frame.midX, prior)
            app.buttons["Undo layout"].tap()
            XCTAssertEqual(switcher.frame.midX, prior, accuracy: 2)
        } else {
            XCTAssertTrue(library.exists)
            let panel = app.buttons["preset-5"]
            let prior = menu.frame.midX
            origin.press(
                forDuration: 0.18,
                thenDragTo: panel.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)))
            XCTAssertTrue(library.waitForNonExistence(timeout: 3))
            XCTAssertTrue(menu.exists)
            menu.tap()
            app.buttons["Undo layout"].firstMatch.tap()
            XCTAssertTrue(library.waitForExistence(timeout: 3))
            XCTAssertEqual(menu.frame.midX, prior, accuracy: 2)
            let top = library.coordinate(withNormalizedOffset: CGVector(dx: -1.3, dy: 2.5))
            origin.press(forDuration: 0.18, thenDragTo: top)
            XCTAssertLessThan(menu.frame.minY, library.frame.minY)
            XCTAssertEqual(menu.frame.midX, library.frame.midX, accuracy: 2)
        }
    }

    func testLongPressAndFloat() {
        let app = start()
        let label = app.buttons["tab-scope"]
        XCTAssertTrue(label.waitForExistence(timeout: 8))
        connectKeyboard(app)
        let thumb = app.buttons["switch-scope"]
        if thumb.exists {
            let before = thumb.frame.midX
            label.press(forDuration: 0.65, thenDragTo: app.buttons["switch-controls"])
            XCTAssertGreaterThan(thumb.frame.midX, before)
            // Wait for the drag to finish and expose its undo action before typing.
            XCTAssertTrue(app.buttons["undo-layout"].waitForExistence(timeout: 3))
            app.typeKey("z", modifierFlags: [.alternate, .shift])
            XCTAssertEqual(thumb.frame.midX, before, accuracy: 2)
            return
        }
        let library = app.buttons["actions-library"]
        label.press(forDuration: 0.65, thenDragTo: app.buttons["preset-5"])
        XCTAssertTrue(library.waitForNonExistence(timeout: 3))
        app.typeKey("z", modifierFlags: [.alternate, .shift])
        XCTAssertTrue(library.waitForExistence(timeout: 3))
        let menu = app.buttons["actions-scope"]
        menu.tap()
        app.buttons["Float panel"].tap()
        let corner = app.images["corner-scope"]
        XCTAssertTrue(corner.waitForExistence(timeout: 3))
        let title = menu.coordinate(withNormalizedOffset: CGVector(dx: -1.6, dy: 0.5))
        let x = menu.frame.midX
        title.press(forDuration: 0.15, thenDragTo: title.withOffset(CGVector(dx: 50, dy: 15)))
        XCTAssertGreaterThan(menu.frame.midX, x + 30)
        let handle = corner.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let width = corner.frame.midX
        handle.press(forDuration: 0.15, thenDragTo: handle.withOffset(CGVector(dx: 50, dy: 20)))
        XCTAssertGreaterThan(corner.frame.midX, width + 30)
        menu.tap()
        app.buttons["Dock panel"].tap()
        XCTAssertTrue(corner.waitForNonExistence(timeout: 3))
    }

    func testHardwareShortcut() {
        let app = start()
        XCTAssertTrue(app.buttons["settings"].waitForExistence(timeout: 8))
        connectKeyboard(app)
        if app.buttons["actions-library"].exists {
            let modifiers: XCUIElement.KeyModifierFlags = [.alternate, .shift]
            func checkFocus(_ id: String) {
                let target = app.buttons["actions-" + id]
                let check = NSPredicate(format: "value == %@", "Focused pane")
                let focused = XCTNSPredicateExpectation(predicate: check, object: target)
                XCTAssertEqual(XCTWaiter.wait(for: [focused], timeout: 3), .completed, id)
            }
            app.typeKey(.downArrow, modifierFlags: modifiers)
            checkFocus("spectrum")
            app.typeKey(.rightArrow, modifierFlags: modifiers)
            checkFocus("controls")
            app.typeKey(.downArrow, modifierFlags: modifiers)
            checkFocus("library")
            app.typeKey(.upArrow, modifierFlags: modifiers)
            checkFocus("controls")
            app.typeKey(.leftArrow, modifierFlags: modifiers)
            checkFocus("spectrum")
            app.typeKey(.downArrow, modifierFlags: modifiers)
            checkFocus("controls")
            app.typeKey(.upArrow, modifierFlags: modifiers)
            checkFocus("spectrum")
            app.buttons["tab-notes"].tap()
            checkFocus("notes")
            app.typeKey(.downArrow, modifierFlags: modifiers)
            checkFocus("controls")
            app.typeKey(.upArrow, modifierFlags: modifiers)
            checkFocus("notes")
            app.buttons["actions-notes"].tap()
            app.buttons["Compare"].tap()
            let item = NSPredicate(format: "label == %@ AND identifier != %@", "Library", "tab-library")
            app.buttons.matching(item).firstMatch.tap()
            let left = app.buttons["actions-notes"]
            let right = app.buttons["actions-library"]
            XCTAssertTrue(app.buttons["switch-library"].waitForExistence(timeout: 3))
            XCTAssertLessThan(left.frame.midX, right.frame.midX)
            app.typeKey(.downArrow, modifierFlags: modifiers)
            checkFocus("library")
            XCTAssertLessThan(left.frame.midX, right.frame.midX)
            app.typeKey(.upArrow, modifierFlags: modifiers)
            checkFocus("notes")
        }
        app.typeKey("k", modifierFlags: [.alternate, .shift])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 3))
    }

    func testSettingsPersist() {
        let app = start()
        let settings = app.buttons["settings"]
        XCTAssertTrue(settings.waitForExistence(timeout: 8))
        settings.tap()
        let drag = app.switches["Drag"].firstMatch
        XCTAssertTrue(drag.waitForExistence(timeout: 3))
        drag.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(drag.value as? String, "0")
        app.buttons["Done"].firstMatch.tap()
        app.terminate()
        app.launch()
        settings.tap()
        XCTAssertTrue(drag.waitForExistence(timeout: 3))
        XCTAssertEqual(drag.value as? String, "0")
    }

    func testSignalAcrossViews() {
        let app = start()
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
            XCTAssertTrue(app.staticTexts["signal-name"].waitForExistence(timeout: 3))
            XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 3))
            app.buttons["switch-notes"].tap()
            XCTAssertTrue(text.waitForExistence(timeout: 3))
            XCTAssertTrue((text.value as? String)?.contains("Signal sample") == true)
        }
    }
}
