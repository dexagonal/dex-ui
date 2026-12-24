package com.dexagonal.showcase

import androidx.compose.ui.test.*
import android.content.Intent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Before
import java.util.UUID
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

@OptIn(ExperimentalTestApi::class)
class ShowcaseTest {
    @get:Rule val ui = createEmptyComposeRule()
    private lateinit var activity: ActivityScenario<MainActivity>

    @Before fun start() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val intent = Intent(ctx, MainActivity::class.java).putExtra("demoProfile", UUID.randomUUID().toString())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity = ActivityScenario.launch(intent)
        ui.waitForIdle()
    }

    @After fun finish() { activity.close() }

    private fun press(key: Key) {
        ui.onRoot().performKeyInput {
            keyDown(Key.AltLeft)
            keyDown(Key.ShiftLeft)
            pressKey(key)
            keyUp(Key.ShiftLeft)
            keyUp(Key.AltLeft)
        }
    }

    private fun drag(from: String, to: String, hold: Boolean = false) {
        val origin = ui.onNodeWithTag(from, useUnmergedTree = true)
        val start = origin.fetchSemanticsNode().boundsInRoot
        val dest = ui.onNodeWithTag(to, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        assertTrue(start.width > 0 && dest.width > 0)
        origin.performTouchInput {
            down(center)
            if (hold) advanceEventTime(750)
            moveTo(center + Offset(0f, 50f), delayMillis = 80)
            moveTo(dest.center - start.topLeft, delayMillis = 320)
            up()
        }
        ui.waitForIdle()
    }

    private fun compact() = ui.onAllNodesWithTag("switch-library").fetchSemanticsNodes().isNotEmpty()

    @Test fun closingACopyDuringDragCancelsItsPreview() {
        press(Key.C)
        ui.onNodeWithTag("actions-scope.2").assertIsDisplayed()
        ui.onNodeWithTag("title-scope.2", useUnmergedTree = true).performTouchInput {
            down(center)
            moveTo(center + Offset(0f, 90f), delayMillis = 80)
            moveTo(center + Offset(0f, 150f), delayMillis = 80)
        }
        ui.waitForIdle()
        press(Key.X)
        ui.onRoot().performTouchInput { up() }
        ui.onNodeWithTag("actions-scope.2").assertDoesNotExist()
        ui.onNodeWithTag("actions-scope").assertIsDisplayed()
    }

    @Test fun groupCollapseAndTabActivation() {
        if (compact()) {
            ui.onNodeWithTag("actions-scope").performClick()
            ui.onNodeWithText("Collapse group").assertDoesNotExist()
            return
        }
        ui.onNodeWithTag("tab-notes").performClick()
        ui.onNodeWithTag("actions-notes").performClick()
        ui.onNodeWithText("Collapse group").performClick()
        ui.onNodeWithTag("rail-notes").assertIsSelected()
        ui.onNodeWithTag("actions-notes").assertDoesNotExist()
        activity.recreate()
        ui.waitForIdle()
        ui.onNodeWithTag("rail-spectrum").performTouchInput { click() }
        ui.onNodeWithTag("actions-spectrum").assertIsDisplayed()
        ui.onNodeWithTag("divider-1").performTouchInput { doubleClick() }
        ui.onNodeWithTag("rail-controls").assertIsSelected()
        press(Key.H)
        ui.onNodeWithTag("tab-controls").assertIsFocused()
        ui.onNodeWithTag("divider-10").performTouchInput { doubleClick() }
        ui.onNodeWithTag("expand-spectrum").performClick()
        ui.onNodeWithTag("tab-spectrum").assertIsFocused()
        val divider = ui.onNodeWithTag("divider-10")
        val before = divider.fetchSemanticsNode().boundsInRoot.top
        divider.performTouchInput { swipe(center, center + Offset(0f, 60f)) }
        assertTrue(divider.fetchSemanticsNode().boundsInRoot.top > before + 20f)
    }

    @Test fun restoringAnOverflowingSideStripRevealsItsSelection() {
        if (compact()) return
        ui.onNodeWithTag("tab-controls").performClick()
        repeat(8) { press(Key.C) }
        press(Key.H)
        val selected = ui.onNodeWithTag("rail-controls.9")
        selected.assertIsSelected().assertIsDisplayed()
        activity.recreate()
        ui.waitForIdle()
        selected.assertIsSelected().assertIsDisplayed()
        selected.performTouchInput { click() }
        ui.onNodeWithTag("actions-controls.9").assertIsDisplayed()
    }

    @Test fun collapsedIconsPreviewWithoutChangingTheDock() {
        if (compact()) return
        ui.onNodeWithTag("panel-style").performClick()
        ui.onNodeWithTag("actions-spectrum").performClick()
        ui.onNodeWithText("Collapse group").performClick()
        val notes = ui.onNodeWithTag("rail-notes").assertContentDescriptionEquals("Notes")
        val scope = ui.onNodeWithTag("actions-scope")
        val bounds = scope.fetchSemanticsNode().boundsInRoot
        val pin = ui.onNodeWithTag("pin-notes")
        notes.performTouchInput { click() }
        pin.assertIsDisplayed()
        assertEquals(bounds, scope.fetchSemanticsNode().boundsInRoot)
        ui.onNodeWithTag("rail-spectrum").assertIsSelected()
        ui.onNodeWithTag("close-preview").performClick()
        pin.assertDoesNotExist()
        notes.performMouseInput { moveTo(center) }
        ui.mainClock.advanceTimeBy(500)
        pin.assertIsDisplayed()
        val spectrumPin = ui.onNodeWithTag("pin-spectrum")
        ui.onNodeWithTag("rail-spectrum").performMouseInput { moveTo(center) }
        pin.assertDoesNotExist()
        ui.mainClock.advanceTimeBy(500)
        spectrumPin.assertIsDisplayed()
        notes.performMouseInput { moveTo(center) }
        spectrumPin.assertDoesNotExist()
        ui.mainClock.advanceTimeBy(500)
        pin.assertIsDisplayed()
        pin.performMouseInput { moveTo(center) }
        ui.mainClock.advanceTimeBy(400)
        pin.assertIsDisplayed()
        scope.performMouseInput { moveTo(center) }
        ui.mainClock.advanceTimeBy(400)
        pin.assertDoesNotExist()
        notes.performClick()
        pin.performClick()
        notes.assertDoesNotExist()
        ui.onNodeWithTag("actions-notes").assertIsDisplayed()
    }

    @Test fun repeatedCopiesAndShortcuts() {
        fun menu(id: String) = ui.onNodeWithTag("actions-$id")
        fun choose(id: String, label: String) {
            menu(id).performClick()
            ui.onNodeWithText(label).performClick()
        }
        choose("scope", "Split right")
        choose("scope.2", "Split below")
        choose("scope.3", "Clone as tab")
        menu("scope.4").assertIsDisplayed()
        activity.recreate()
        ui.waitForIdle()
        choose("scope.4", "Close copy")
        menu("scope.3").assertIsDisplayed()
        press(Key.C)
        menu("scope.4").assertIsDisplayed()
        press(Key.X)
        menu("scope.3").assertIsDisplayed()
        choose("scope.3", "Close copy")
        ui.onNodeWithTag("settings").performClick()
        ui.onNode(hasText("Split into a new pane") and isToggleable()).performClick().assertIsOff()
        ui.onNodeWithText("Done").performClick()
        menu("scope.2").performClick()
        ui.onNodeWithText("Split right").assertDoesNotExist()
        ui.onNodeWithText("Clone as tab").assertIsDisplayed()
        ui.onNodeWithText("Close copy").performClick()
        menu("scope").assertIsDisplayed()
    }

    @Test fun materialStylesKeepControlsAndPolicyIntact() {
        val style = ui.onNodeWithTag("panel-style")
        val spectrum = ui.onAllNodesWithTag("actions-spectrum")
        val original = spectrum.fetchSemanticsNodes().firstOrNull()?.boundsInRoot?.center?.y
        style.performClick()
        ui.onNodeWithTag("grip-scope").assertIsDisplayed()
        if (original != null) {
            assertTrue(spectrum.fetchSemanticsNodes().first().boundsInRoot.center.y > original + 48f)
        }
        ui.onNodeWithTag("actions-scope").performClick()
        ui.onNodeWithText("Open in sheet").assertIsDisplayed()
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
        style.performClick()
        ui.onNodeWithTag("grip-scope").assertDoesNotExist()
        ui.onNodeWithTag("tab-scope").assertIsDisplayed()
        style.performClick().assertContentDescriptionEquals("Use Aurora panels")
    }

    @Test fun blankTitleAndHeldTabDrag() {
        for (handle in listOf("title-scope", "tab-scope")) {
            if (compact()) {
                val thumb = ui.onNodeWithTag("switch-scope")
                val x = thumb.fetchSemanticsNode().boundsInRoot.center.x
                drag(handle, "switch-controls", handle.startsWith("tab"))
                assertTrue(thumb.fetchSemanticsNode().boundsInRoot.center.x > x)
                ui.onNodeWithContentDescription("Undo layout").performClick()
                assertEquals(x, thumb.fetchSemanticsNode().boundsInRoot.center.x, 1f)
            } else {
                drag(handle, "preset-4", handle.startsWith("tab"))
                ui.onNodeWithTag("actions-library").assertDoesNotExist()
                ui.onNodeWithTag("actions-scope").assertIsDisplayed()
                press(Key.Z)
                ui.onNodeWithTag("actions-library").assertIsDisplayed()
            }
        }
    }

    @Test fun permissionsAndKeys() {
        press(Key.DirectionRight)
        ui.onNodeWithTag("tab-spectrum").assertIsFocused()
        press(Key.DirectionLeft)
        ui.onNodeWithTag("tab-scope").assertIsFocused()
        if (!compact()) {
            press(Key.DirectionDown)
            ui.onNodeWithTag("actions-spectrum").assert(hasStateDescription("Focused pane"))
            ui.onNodeWithTag("tab-spectrum").assertIsFocused()
            press(Key.DirectionRight)
            ui.onNodeWithTag("tab-controls").assertIsFocused()
            press(Key.DirectionDown)
            ui.onNodeWithTag("tab-library").assertIsFocused()
            press(Key.DirectionUp)
            ui.onNodeWithTag("tab-controls").assertIsFocused()
            press(Key.DirectionLeft)
            ui.onNodeWithTag("tab-spectrum").assertIsFocused()
            press(Key.DirectionDown)
            ui.onNodeWithTag("tab-controls").assertIsFocused()
            press(Key.DirectionUp)
            ui.onNodeWithTag("tab-spectrum").assertIsFocused()
            ui.onNodeWithTag("tab-notes").performClick()
            press(Key.DirectionDown)
            ui.onNodeWithTag("tab-controls").assertIsFocused()
            press(Key.DirectionUp)
            ui.onNodeWithTag("tab-notes").assertIsFocused()
            ui.onNodeWithTag("actions-notes").performClick()
            val previous = ui.onNodeWithText("Previous pane")
            previous.assertIsFocused()
            previous.performKeyInput { pressKey(Key.DirectionDown) }
            val next = ui.onNodeWithText("Next pane")
            next.assertIsFocused()
            next.performKeyInput { pressKey(Key.DirectionUp) }
            previous.assertIsFocused()
            previous.performKeyInput { pressKey(Key.Escape) }
            previous.assertDoesNotExist()
            ui.onNodeWithTag("actions-notes").performClick()
            previous.assertIsFocused()
            previous.performKeyInput { pressKey(Key.Enter) }
            ui.onNodeWithTag("actions-scope").assert(hasStateDescription("Focused pane"))
            ui.onNodeWithTag("actions-scope").performClick()
            ui.onNodeWithText("Compare").performClick()
            ui.onNode(hasText("Library") and hasAnyAncestor(isPopup())).performClick()
            val left = ui.onNodeWithTag("actions-scope")
            val right = ui.onNodeWithTag("actions-library")
            assertTrue(left.fetchSemanticsNode().boundsInRoot.left < right.fetchSemanticsNode().boundsInRoot.left)
            press(Key.DirectionDown)
            ui.onNodeWithTag("tab-library").assertIsFocused()
            assertTrue(left.fetchSemanticsNode().boundsInRoot.left < right.fetchSemanticsNode().boundsInRoot.left)
            press(Key.DirectionUp)
            ui.onNodeWithTag("tab-scope").assertIsFocused()
            left.performClick()
            ui.onNodeWithText("Full layout").performClick()
        }
        press(Key.K)
        ui.onNodeWithTag("panel-settings-heading").assertIsDisplayed()
        ui.onNodeWithText("Drag").performClick().assertIsOff()
        ui.onNodeWithText("Done").performClick()
        activity.recreate()
        ui.onNodeWithTag("settings").performClick()
        ui.onNodeWithText("Drag").assertIsOff()
        ui.onNodeWithText("Done").performClick()
        drag("title-scope", if (compact()) "switch-controls" else "preset-4")
        if (compact()) ui.onNodeWithContentDescription("Undo layout").assertDoesNotExist()
        else ui.onNodeWithTag("actions-library").assertIsDisplayed()
    }

    @Test fun floatResizeAndDockOrSheet() {
        ui.onNodeWithTag("actions-scope").performClick()
        if (compact()) {
            ui.onNodeWithText("Open in sheet").performClick()
            ui.onAllNodesWithText("Library").onLast().performClick()
            ui.onNodeWithTag("preset-2").performScrollTo().performClick()
            ui.onNodeWithText("Done").performClick()
            ui.onNodeWithTag("signal-name").assertTextEquals("Copper wire")
        } else {
            ui.onNodeWithText("Float panel").performClick()
            val corner = ui.onNodeWithTag("corner-scope")
            val x = corner.fetchSemanticsNode().boundsInRoot.center.x
            corner.performTouchInput { swipe(center, center + Offset(150f, 80f), 400) }
            assertTrue(corner.fetchSemanticsNode().boundsInRoot.center.x > x + 50f)
            ui.onNodeWithTag("actions-scope").performClick()
            ui.onNodeWithText("Dock panel").performClick()
            corner.assertDoesNotExist()
        }
    }

    @Test fun signalAcrossPanels() {
        val compact = ui.onAllNodesWithTag("switch-library").fetchSemanticsNodes().isNotEmpty()
        if (compact) ui.onNodeWithTag("switch-library").performClick()
        ui.onNodeWithTag("preset-2").performScrollTo().performClick()
        if (compact) ui.onNodeWithTag("switch-scope").performClick()
        ui.onNodeWithTag("signal-name").assertTextEquals("Copper wire")
        if (compact) {
            ui.onNodeWithTag("switch-controls").performClick()
            ui.onNodeWithContentDescription("Frequency").performSemanticsAction(
                androidx.compose.ui.semantics.SemanticsActions.SetProgress
            ) { it(615f) }
            ui.onNodeWithTag("switch-scope").performClick()
            ui.onNodeWithTag("signal-name").assertTextEquals("Custom")
            ui.onNodeWithTag("switch-notes").performClick()
            ui.onNodeWithTag("notes").performTextReplacement("Independent view state")
            ui.onNodeWithTag("switch-scope").performClick()
            ui.onNodeWithTag("switch-notes").performClick()
            ui.onNodeWithTag("notes").assertTextContains("Independent view state")
        } else {
            ui.onNodeWithContentDescription("Frequency").assertIsDisplayed()
            ui.onNodeWithText("Notes").performClick()
            ui.onNodeWithTag("notes").assertIsDisplayed()
        }
    }
}
