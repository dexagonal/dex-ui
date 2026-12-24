package com.dexagonal.panels

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog

/** Only enable policy editing for users authorized to change the host's rules. */
@Composable
fun PanelSettings(
    store: PanelStore,
    labels: PanelText = PanelText(),
    editPolicies: Boolean = false,
    initial: String? = null,
    dismiss: () -> Unit
) {
    var selected by remember(store) { mutableStateOf(store.source(store.focus)) }
    var message by remember { mutableStateOf<String?>(null) }
    Dialog(onDismissRequest = dismiss) {
        Surface(shape = MaterialTheme.shapes.extraLarge) {
            Column(Modifier.fillMaxWidth().padding(20.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(labels.settings, style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.weight(1f).testTag("panel-settings-heading").semantics { heading() })
                    TextButton(onClick = dismiss) { Text(labels.done) }
                }
                message?.let {
                    Text(it, color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                }
                Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                    if (editPolicies) {
                        Heading(labels.policies)
                        Choice(store.panel(selected).title, store.registered.map { it.id }, { store.panel(it).title }) { selected = it }
                        val p = store.panel(selected).policy
                        fun set(rule: PanelPolicy) {
                            store.configure(mapOf(selected to rule))
                            message = null
                        }
                        Flag(labels.move, p.move) { set(p.copy(move = it)) }
                        Flag(labels.drag, p.drag) { set(p.copy(drag = it)) }
                        Flag(labels.resizeFlag, p.resize) { set(p.copy(resize = it)) }
                        Flag(labels.split, p.split) { set(p.copy(split = it)) }
                        Flag(labels.clone, p.clone) { set(p.copy(clone = it)) }
                        Flag(labels.floating, p.float) { set(p.copy(float = it)) }
                        HorizontalDivider(Modifier.padding(vertical = 12.dp))
                    }
                    Heading(labels.keyboard)
                    for (action in PanelAction.entries) {
                        BindingEditor(action, labels, store.bindings.values[action]) { chord ->
                            val keys = store.bindings.values.toMutableMap()
                            if (chord == null) keys.remove(action) else keys[action] = chord
                            val next = PanelBindings(keys)
                            if (next.valid) {
                                store.bind(next)
                                message = null
                            } else message = labels.conflict
                        }
                    }
                    TextButton({ store.bind(PanelBindings()); message = null }) { Text(labels.reset) }
                    if (initial != null) {
                        HorizontalDivider()
                        TextButton(onClick = {
                            if (runCatching { store.restore(initial) }.getOrDefault(false)) dismiss()
                            else message = labels.restricted
                        }) { Text(labels.resetLayout) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Heading(label: String) {
    Text(label, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(vertical = 8.dp).semantics { heading() })
}

@Composable
private fun Flag(label: String, on: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(on, role = Role.Switch, onValueChange = change),
        verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = on, onCheckedChange = null)
    }
}

@Composable
private fun BindingEditor(
    action: PanelAction, labels: PanelText, chord: PanelChord?, apply: (PanelChord?) -> Unit
) {
    var open by remember { mutableStateOf(false) }
    fun name(m: Modifiers) = labels.modifierNames[m] ?: m.name
    TextButton(onClick = { open = !open }, modifier = Modifier.fillMaxWidth().testTag("bind-${action.name}")) {
        Text(action.label(labels), modifier = Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface)
        Text(chord?.title(labels) ?: labels.clear)
    }
    if (open) Row {
        if (chord != null) Choice(name(chord.modifiers), Modifiers.entries, ::name) {
            apply(chord.copy(modifiers = it))
        }
        Choice(chord?.key?.replaceFirstChar { it.uppercase() } ?: labels.clear, listOf("") + PanelChord.keys,
            { key -> key.replaceFirstChar { it.uppercase() }.ifEmpty { labels.clear } }) {
            apply(if (it.isEmpty()) null else PanelChord(it, chord?.modifiers ?: Modifiers.AltShift))
        }
    }
}

@Composable
private fun <T> Choice(current: String, options: List<T>, label: (T) -> String, pick: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        TextButton(onClick = { open = true }) { Text("$current  ▾") }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { option ->
                DropdownMenuItem(text = { Text(label(option)) }, onClick = { open = false; pick(option) })
            }
        }
    }
}
