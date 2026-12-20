package com.dexagonal.panels

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import org.json.JSONObject

data class PanelPolicy(
    val move: Boolean = true,
    val drag: Boolean = true,
    val transfer: Boolean = true,
    val resize: Boolean = true,
    val float: Boolean = true,
    val minWidth: Int = 168,
    val minHeight: Int = 120
) {
    internal fun json() = JSONObject().put("move", move).put("drag", drag)
        .put("transfer", transfer).put("resize", resize).put("float", float)
        .put("minWidth", minWidth).put("minHeight", minHeight)
}

class Panel(
    val id: String,
    val title: String,
    val policy: PanelPolicy = PanelPolicy(),
    val icon: (@Composable (Color) -> Unit)? = null
)

enum class Edge { Left, Right, Top, Bottom, Stack, Before, After }

data class PanelText(
    val actions: String = "Panel actions",
    val compare: String = "Compare",
    val openSheet: String = "Open in sheet",
    val full: String = "Full layout",
    val single: String = "Single panel",
    val move: String = "Move",
    val earlier: String = "Move earlier",
    val later: String = "Move later",
    val undo: String = "Undo layout",
    val resize: String = "Resize panels",
    val done: String = "Done",
    val edgeNames: Map<Edge, String> = mapOf(
        Edge.Left to "Left", Edge.Right to "Right", Edge.Top to "Above", Edge.Bottom to "Below",
        Edge.Stack to "As a tab", Edge.Before to "Before", Edge.After to "After"
    )
)

data class PanelTheme(
    val surface: Color, val canvas: Color, val foreground: Color,
    val muted: Color, val accent: Color, val radius: Dp = 12.dp, val gap: Dp = 12.dp
)

internal object PanelsBridge {
    init { System.loadLibrary("dex_panels_mobile") }
    @JvmStatic external fun call(input: String): String
}

class PanelException(val code: String) : IllegalArgumentException(code)
