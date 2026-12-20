package com.dexagonal.showcase

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.dexagonal.panels.Edge
import com.dexagonal.panels.Panel
import com.dexagonal.panels.PanelPolicy
import com.dexagonal.panels.PanelStore
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class ShowcaseTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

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

    @Test fun nativeLayoutAndPolicy() {
        val panels = listOf(Panel("a","A",PanelPolicy(drag=false)), Panel("b","B"))
        val source = """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        val store = PanelStore(panels, source)
        assertFalse(store.move("a","b",Edge.Top,true))
        assertEquals("dragDisabled",store.lastError)
        assertTrue(store.move("a","b",Edge.Top))
        assertTrue(store.resize("",0.63))
        store.reorder("b",0)
        val restored = PanelStore(panels,store.snapshot())
        assertEquals(listOf("b","a"),restored.order)
        assertEquals(store.layout(),restored.layout())
        store.undo()
        assertEquals(listOf("a","b"),store.order)
    }
}
