package com.dexagonal.panels

import android.view.KeyEvent as AndroidKey
import androidx.compose.ui.input.key.*
import org.json.JSONObject

enum class PanelAction {
    Previous, Next, PreviousPane, NextPane, Undo, Redo, Earlier, Later, Settings,
    SplitRight, SplitBelow, Clone, CloseCopy, ToggleGroup;

    internal fun label(text: PanelText) = when (this) {
        Previous -> text.previous
        Next -> text.next
        PreviousPane -> text.previousPane
        NextPane -> text.nextPane
        Undo -> text.undo
        Redo -> text.redo
        Earlier -> text.earlier
        Later -> text.later
        Settings -> text.settings
        SplitRight -> text.splitRight
        SplitBelow -> text.splitBelow
        Clone -> text.clone
        CloseCopy -> text.closeCopy
        ToggleGroup -> text.toggleGroup
    }
}

enum class Modifiers {
    AltShift, CtrlShift, MetaShift, CtrlAlt;

    internal fun matches(e: KeyEvent): Boolean {
        val alt = this == AltShift || this == CtrlAlt
        val ctrl = this == CtrlShift || this == CtrlAlt
        return alt == e.isAltPressed && ctrl == e.isCtrlPressed &&
            (this == MetaShift) == e.isMetaPressed && (this != CtrlAlt) == e.isShiftPressed
    }
}

data class PanelChord(val key: String, val modifiers: Modifiers = Modifiers.AltShift) {
    internal fun title(labels: PanelText) =
        (labels.modifierNames[modifiers] ?: modifiers.name) + " + " + key.replaceFirstChar { it.uppercase() }

    internal fun matches(e: KeyEvent) = modifiers.matches(e) && e.key.nativeKeyCode == when (key) {
        "←" -> AndroidKey.KEYCODE_DPAD_LEFT
        "→" -> AndroidKey.KEYCODE_DPAD_RIGHT
        "↑" -> AndroidKey.KEYCODE_DPAD_UP
        "↓" -> AndroidKey.KEYCODE_DPAD_DOWN
        else -> AndroidKey.keyCodeFromString("KEYCODE_" + key.uppercase())
    }

    companion object {
        val keys = listOf("←", "→", "↑", "↓", "space") + "abcdefghijklmnopqrstuvwxyz0123456789".map { it.toString() }
    }
}

data class PanelBindings(val values: Map<PanelAction, PanelChord> = mapOf(
    PanelAction.Previous to PanelChord("←"), PanelAction.Next to PanelChord("→"),
    PanelAction.PreviousPane to PanelChord("↑"), PanelAction.NextPane to PanelChord("↓"),
    PanelAction.Undo to PanelChord("z"), PanelAction.Redo to PanelChord("y"),
    PanelAction.Earlier to PanelChord("b"), PanelAction.Later to PanelChord("a"),
    PanelAction.Settings to PanelChord("k"),
    PanelAction.SplitRight to PanelChord("l"), PanelAction.SplitBelow to PanelChord("d"),
    PanelAction.Clone to PanelChord("c"), PanelAction.CloseCopy to PanelChord("x"),
    PanelAction.ToggleGroup to PanelChord("h")
)) {
    val valid get() = values.values.all { it.key in PanelChord.keys } && values.values.distinct().size == values.size

    fun encode(): String = JSONObject().also {
        for ((action, chord) in values) {
            it.put(action.name, JSONObject().put("key", chord.key).put("modifiers", chord.modifiers.name))
        }
    }.toString()

    companion object {
        fun decode(source: String): PanelBindings {
            val obj = JSONObject(source)
            val keys = obj.keys().asSequence().associate { id ->
                val chord = obj.getJSONObject(id)
                PanelAction.valueOf(id) to PanelChord(chord.getString("key"),
                    Modifiers.valueOf(chord.getString("modifiers")))
            }
            return PanelBindings(keys).also { require(it.valid) }
        }
    }
}

internal fun Host.handleKey(event: KeyEvent, settings: (() -> Unit)?): Boolean {
    if (event.type != KeyEventType.KeyDown) return false
    val action = store.bindings.values.entries.firstOrNull { it.value.matches(event) }?.key ?: return false
    val order = store.order
    val index = order.indexOf(store.focus)
    when (action) {
        PanelAction.Previous -> focusTab(order[(index - 1).mod(order.size)])
        PanelAction.Next -> focusTab(order[(index + 1).mod(order.size)])
        PanelAction.PreviousPane, PanelAction.NextPane -> return focusPane(store.focus, action == PanelAction.NextPane)
        PanelAction.Undo -> store.undo()
        PanelAction.Redo -> store.redo()
        PanelAction.Earlier -> store.reorder(store.focus, index - 1)
        PanelAction.Later -> store.reorder(store.focus, index + 1)
        PanelAction.Settings -> settings?.invoke() ?: return false
        PanelAction.ToggleGroup -> {
            val id = preview.id ?: store.focus
            if (toggleTarget(id) == null) return false
            if (event.nativeKeyEvent.repeatCount == 0) toggleGroup(id, select = preview.id != null)
        }
        PanelAction.SplitRight, PanelAction.SplitBelow, PanelAction.Clone, PanelAction.CloseCopy -> {
            if (action !in store.viewActions(store.focus)) return false
            if (event.nativeKeyEvent.repeatCount > 0) return true
            if (editView(action, store.focus)) focusTab(store.focus)
        }
    }
    return true
}
