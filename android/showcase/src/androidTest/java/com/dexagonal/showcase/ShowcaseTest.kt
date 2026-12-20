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
