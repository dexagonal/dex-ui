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
    val minHeight: Int = 120,
    val split: Boolean = false,
    val clone: Boolean = false
) {
    internal fun json() = JSONObject().put("move", move).put("drag", drag)
        .put("transfer", transfer).put("resize", resize).put("float", float)
        .put("split", split).put("clone", clone)
        .put("minWidth", minWidth).put("minHeight", minHeight)

    companion object {
        fun encode(policies: Map<String, PanelPolicy>) = JSONObject().also {
            for ((id, policy) in policies) it.put(id, policy.json())
        }.toString()

        fun decode(source: String): Map<String, PanelPolicy> {
            val obj = JSONObject(source)
            return obj.keys().asSequence().associate { id ->
                val p = obj.getJSONObject(id)
                id to PanelPolicy(p.getBoolean("move"), p.getBoolean("drag"), p.getBoolean("transfer"),
                    p.getBoolean("resize"), p.getBoolean("float"), p.getInt("minWidth"), p.getInt("minHeight"),
                    p.getBoolean("split"), p.getBoolean("clone"))
            }
        }
    }
}

class Panel private constructor(
    val id: String,
    val title: String,
    val policy: PanelPolicy,
    val source: String,
    val icon: (@Composable (Color) -> Unit)?
) {
    constructor(id: String, title: String, policy: PanelPolicy = PanelPolicy(),
                icon: (@Composable (Color) -> Unit)? = null) : this(id, title, policy, id, icon)

    internal constructor(id: String, panel: Panel) :
        this(id, panel.title + " · " + id.substringAfterLast('.'), panel.policy, panel.id, panel.icon)
}

enum class Edge { Left, Right, Top, Bottom, Stack, Before, After }
enum class PanelAxis { X, Y }

data class PanelText(
    val actions: String = "Panel actions",
    val split: String = "Split into a new pane",
    val splitRight: String = "Split right",
    val splitBelow: String = "Split below",
    val clone: String = "Clone as tab",
    val closeCopy: String = "Close copy",
    val collapseGroup: String = "Collapse group",
    val expandGroup: String = "Expand group",
    val toggleGroup: String = "Collapse or expand group",
    val pinOpen: String = "Pin open",
    val closePreview: String = "Close preview",
    val compare: String = "Compare",
    val openSheet: String = "Open in sheet",
    val full: String = "Full layout",
    val single: String = "Single panel",
    val move: String = "Move",
    val earlier: String = "Move earlier",
    val later: String = "Move later",
    val undo: String = "Undo layout",
    val resize: String = "Resize panels",
    val redo: String = "Redo layout",
    val dock: String = "Dock panel",
    val floating: String = "Float panel",
    val settings: String = "Workspace settings",
    val keyboard: String = "Keyboard shortcuts",
    val policies: String = "Panel permissions",
    val drag: String = "Drag",
    val resizeFlag: String = "Resize",
    val previous: String = "Previous panel",
    val next: String = "Next panel",
    val clear: String = "Unassigned",
    val reset: String = "Restore defaults",
    val resetLayout: String = "Reset layout",
    val conflict: String = "Another action already uses this shortcut.",
    val restricted: String = "This change is unavailable.",
    val modifierNames: Map<Modifiers, String> = mapOf(
        Modifiers.AltShift to "Alt + Shift", Modifiers.CtrlShift to "Ctrl + Shift",
        Modifiers.MetaShift to "Meta + Shift", Modifiers.CtrlAlt to "Ctrl + Alt"
    ),
    val done: String = "Done",
    val edgeNames: Map<Edge, String> = mapOf(
        Edge.Left to "Left", Edge.Right to "Right", Edge.Top to "Above", Edge.Bottom to "Below",
        Edge.Stack to "As a tab", Edge.Before to "Before", Edge.After to "After"
    ),
    val previousPane: String = "Previous pane",
    val nextPane: String = "Next pane",
    val focusedPane: String = "Focused pane"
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
