package com.dexagonal.showcase

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.dexagonal.panels.*
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.assertEquals

@OptIn(ExperimentalTestApi::class)
class PanelAppearanceTest {
    @get:Rule val ui = createComposeRule()

    @Test fun headerSeparatorFollowsTheContentEdgeAndCanBeHidden() {
        val store = PanelStore(
            listOf(Panel("a", "Alpha")),
            """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a"]},"floats":[]}]}"""
        )
        val header = mutableStateOf(PanelHeader(background = Color.Black))
        assertEquals(1.dp, header.value.separator.thickness)
        check(!LabStyle.Aurora.appearance().defaults.header.separator.visible)
        ui.setContent {
            PanelWorkspace(store, Modifier.fillMaxSize().testTag("dock"),
                appearance = PanelAppearance(defaults = PanelStyle(header = header.value))) {
                Box(Modifier.fillMaxSize().testTag("content"))
            }
        }
        for (position in listOf(HeaderPosition.Top, HeaderPosition.Bottom)) {
            val line = HeaderSeparator(color = Color.Green, thickness = 16.dp)
            for (separator in listOf(line, line.copy(visible = false), line.copy(thickness = 0.dp))) {
                ui.runOnIdle { header.value = header.value.copy(position = position, separator = separator) }
                val title = ui.onNodeWithTag("title-a", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
                val body = ui.onNodeWithTag("content", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
                val gap = if (position == HeaderPosition.Top) body.top - title.bottom else title.top - body.bottom
                val thickness = with(ui.density) { (if (separator == line) 16.dp else 0.dp).toPx() }
                assertEquals(thickness, gap, 1f)
                assertEquals(with(ui.density) { 48.dp.toPx() }, title.height, 1f)
                if (separator == line) {
                    val dock = ui.onNodeWithTag("dock")
                    val edge = if (position == HeaderPosition.Top) title.bottom + gap/2 else title.top - gap/2
                    val y = (edge - dock.fetchSemanticsNode().boundsInRoot.top).toInt()
                    val image = dock.captureToImage().toPixelMap()
                    assertEquals(Color.Green, image[image.width / 2, y])
                }
            }
        }
    }

    @Test fun panelBackgroundLeavesTheCornersClear() {
        val store = PanelStore(
            listOf(Panel("a", "Alpha")),
            """{"version":1,"focus":"a","windows":[{"id":"main","root":{"kind":"stack","active":"a","tabs":["a"]},"floats":[]}]}"""
        )
        val style = PanelStyle(
            header = PanelHeader(position = HeaderPosition.Hidden),
            material = PanelMaterial(MaterialKind.Translucent, opacity = 0f),
            shape = PanelShape(ShapeKind.Round, size = 40.dp)
        )
        val design = mutableStateOf(PanelAppearance(
            defaults = style, background = PanelBackground { Box(Modifier.fillMaxSize().background(Color.Magenta)) }
        ))
        ui.setContent {
            PanelWorkspace(store, Modifier.fillMaxSize().testTag("dock"),
                theme = panelTheme().copy(canvas = Color.Black), appearance = design.value) {
                Box(Modifier.fillMaxSize())
            }
        }
        fun checkPixels(clipped: Boolean) {
            val image = ui.onNodeWithTag("dock").captureToImage().toPixelMap()
            check((image[3,3].red < 0.1f) == clipped)
            check(image[image.width/2,image.height/3].red > 0.9f)
        }
        checkPixels(false)
        for (kind in listOf(ShapeKind.Round, ShapeKind.Chamfer)) {
            ui.runOnIdle {
                design.value = design.value.copy(clipBackgroundToPanels = true,
                    defaults = style.copy(shape = style.shape.copy(kind = kind)))
            }
            checkPixels(true)
        }
    }

    @Test fun collapseOptionsUseGroupOrientationAndPanelOverrides() {
        val design = PanelAppearance(
            workspace = { it.copy(collapse = it.collapse.copy(hover = StripAction.Overlay)) },
            group = { group, s -> if (group.collapsed == PanelAxis.X)
                s.copy(collapse = s.collapse.copy(tabs = CollapsedTabs.Icons)) else s },
            panels = mapOf("b" to { it.copy(collapse = it.collapse.copy(click = StripAction.None, hoverDelay = 500)) })
        )
        val group = PanelGroup(listOf("a", "b"), "a", collapsed = PanelAxis.X)
        assertEquals(PanelCollapse(tabs = CollapsedTabs.Icons, hover = StripAction.Overlay), design.resolve(group).collapse)
        assertEquals(PanelCollapse(CollapsedTabs.Icons, StripAction.None, StripAction.Overlay, 500),
            design.resolve(group, "b").collapse)
        assertEquals(CollapsedTabs.Both, design.resolve(group.copy(collapsed = PanelAxis.Y)).collapse.tabs)
    }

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
