package com.dexagonal.panels

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.*
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun Actions(host: Host, group: PanelGroup) {
    val id = group.active
    var open by remember { mutableStateOf(false) }
    var mode by remember { mutableStateOf("") }
    var destination by remember { mutableStateOf("") }
    val store = host.store
    val p = store.panel(id).policy
    val l = host.labels
    fun close() { open = false; mode = ""; destination = "" }
    Box {
        IconButton(onClick = { open = true }, modifier = Modifier.testTag("actions-$id")
            .semantics {
                contentDescription = l.actions
                if (host.store.focus == id) stateDescription = l.focusedPane
            }) {
            Text("•••", color = host.theme.foreground, fontSize = 17.sp)
        }
        DropdownMenu(expanded = open, onDismissRequest = ::close,
            modifier = Modifier.onPreviewKeyEvent { event ->
                if (event.key != Key.Escape || event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                close()
                true
            }) {
            host.appearance.Part(PanelPart.Menu,group,label = l.actions) {
                when {
                    destination.isNotEmpty() -> Edge.entries.forEach { edge ->
                        DropdownMenuItem(text = { Text(l.edgeNames[edge] ?: edge.name) }, onClick = {
                            store.move(id, destination, edge)
                            host.show(false)
                            close()
                        })
                    }
                    mode.isNotEmpty() -> store.panels.filter { it.id != id && (mode != "move" || store.floating(it.id) == null) }.forEach { other ->
                        DropdownMenuItem(text = { Text(other.title) }, onClick = {
                            when (mode) {
                                "sheet" -> { host.inspect(other.id); close() }
                                "pair" -> { host.compare(id, other.id); close() }
                                else -> destination = other.id
                            }
                        })
                    }
                    else -> {
                        if (host.panes.size > 1) {
                            for (action in listOf(PanelAction.PreviousPane, PanelAction.NextPane)) {
                                val chord = store.bindings.values[action]
                                DropdownMenuItem(text = { Text(action.label(l)) }, trailingIcon = {
                                    if (chord != null) Text(chord.title(l))
                                }, onClick = {
                                    close()
                                    host.focusPane(id, action == PanelAction.NextPane)
                                })
                            }
                        }
                        ViewActions(host, id, ::close)
                        if (store.canUndo) DropdownMenuItem(text = { Text(l.undo) }, onClick = { store.undo(); close() })
                        if (store.canRedo) DropdownMenuItem(text = { Text(l.redo) }, onClick = { store.redo(); close() })
                        if (host.wide && !host.docked) DropdownMenuItem(text = { Text(l.full) }, onClick = { host.show(false); close() })
                        if (host.canPair) {
                            DropdownMenuItem(text = { Text(l.single) }, onClick = { store.select(id); host.show(true); close() })
                            DropdownMenuItem(text = { Text(l.compare) }, onClick = { mode = "pair" })
                        }
                        DropdownMenuItem(text = { Text(l.openSheet) }, onClick = { mode = "sheet" })
                        if (p.move) {
                            if (host.docked) {
                                if (store.floating(id) != null) {
                                    DropdownMenuItem(text = { Text(l.dock) }, onClick = { store.dock(id); close() })
                                } else if (p.float) {
                                    DropdownMenuItem(text = { Text(l.floating) }, onClick = { store.float(id); close() })
                                }
                            } else {
                                val index = store.order.indexOf(id)
                                DropdownMenuItem(text = { Text(l.earlier) }, enabled = index > 0,
                                    onClick = { store.reorder(id, index - 1); close() })
                                DropdownMenuItem(text = { Text(l.later) }, enabled = index < store.order.lastIndex,
                                    onClick = { store.reorder(id, index + 1); close() })
                            }
                            if (host.wide) DropdownMenuItem(text = { Text(l.move) }, onClick = { mode = "move" })
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PanelSheet(host: Host, id: String, dismiss: () -> Unit) {
    val group = PanelGroup(listOf(id),id,compact = true,floating = true)
    val style = host.appearance.resolve(group, host.store.source(id))
    val h = style.header
    val title = host.store.panel(id).title
    val content: @Composable () -> Unit = {
        host.appearance.Part(PanelPart.Header,group,label = title) {
            Row(Modifier.fillMaxWidth().height(h.extent.coerceAtLeast(48.dp)).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically) {
                host.appearance.Part(PanelPart.Tab,group,label = title) {
                    Text(title, modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleMedium.merge(h.textStyle),
                        color = h.color ?: host.theme.foreground)
                }
                host.appearance.Part(PanelPart.Actions,group,label = host.labels.done) {
                    TextButton(onClick = dismiss) { Text(host.labels.done) }
                }
            }
        }
    }
    val bar: @Composable () -> Unit = {
        HeaderBar(h.separator, host.theme.muted.copy(alpha = 0.18f), h.position == HeaderPosition.Bottom, content)
    }
    ModalBottomSheet(onDismissRequest = dismiss, containerColor = host.theme.surface) {
        PanelSurface(host,group,style,Modifier.fillMaxWidth(),backdrop = null) {
            Column {
                if (h.position != HeaderPosition.Bottom) bar()
                Box(Modifier.fillMaxWidth().fillMaxHeight(0.7f)) { host.Body(id) }
                if (h.position == HeaderPosition.Bottom) bar()
            }
        }
    }
}
