package com.dexagonal.showcase

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.dexagonal.panels.*
import org.junit.Rule
import org.junit.Test

@OptIn(ExperimentalTestApi::class)
class PanelAppearanceTest {
    @get:Rule val ui = createComposeRule()

    @Test fun bottomBarKeepsTheResizeGripClearOfTheMenu() {
        val store = PanelStore(
            listOf(Panel("a", "Alpha"), Panel("b", "Beta")),
            """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        )
        store.float("a")
        val design = PanelAppearance(defaults = PanelStyle(header = PanelHeader(position = HeaderPosition.Bottom)))
        ui.setContent { PanelWorkspace(store, Modifier.fillMaxSize(), appearance = design) { Text("Body $it") } }
        val menu = ui.onNodeWithTag("actions-a").assertIsDisplayed()
        if (ui.onAllNodesWithTag("switch-a").fetchSemanticsNodes().isEmpty()) {
            val handle = ui.onNodeWithTag("corner-a").assertIsDisplayed()
            val bottom = handle.fetchSemanticsNode().boundsInRoot.bottom
            check(bottom <= menu.fetchSemanticsNode().boundsInRoot.top)
        }
        menu.performTouchInput { click() }
        ui.onNode(isPopup()).assertExists()
    }

    @Test fun keyboardSelectionWithCustomAndHiddenHeaders() {
        val store = PanelStore(
            listOf(Panel("a", "Alpha"), Panel("b", "Beta")),
            """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a","b"]},"floats":[]}]}"""
        )
        val design = PanelAppearance(
            panels = mapOf("b" to { s -> s.copy(header = s.header.copy(position = HeaderPosition.Hidden)) }),
            component = { ctx, render ->
                if (ctx.part == PanelPart.Header) Text("Custom title") else render()
            }
        )
        ui.setContent { PanelWorkspace(store, Modifier.fillMaxSize(), appearance = design) { Text("Body $it") } }
        fun next() = ui.onRoot().performKeyInput {
            keyDown(Key.AltLeft)
            keyDown(Key.ShiftLeft)
            pressKey(Key.DirectionRight)
            keyUp(Key.ShiftLeft)
            keyUp(Key.AltLeft)
        }
        ui.onNodeWithText("Custom title").assertIsDisplayed()
        next()
        ui.onNodeWithText("Body b").assertIsDisplayed()
        ui.onNodeWithText("Custom title").assertDoesNotExist()
        next()
        ui.onNodeWithText("Body a").assertIsDisplayed()
        next()
        ui.onNodeWithText("Body b").assertIsDisplayed()
    }
}
