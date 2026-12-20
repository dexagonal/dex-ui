package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun PanelCard(host: Host, tabs: List<String>, active: String, compact: Boolean, modifier: Modifier) {
    val t = host.theme
    Column(modifier.clip(RoundedCornerShape(t.radius)).background(t.surface)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f)) {
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    for (id in tabs) key(id) {
                        val panel = host.store.panel(id)
                        val color = if (id == active) t.accent else t.muted
                        TextButton(onClick = { if (!compact || host.panes.size > 1) host.store.select(id) },
                            modifier = Modifier.heightIn(min = 48.dp).focusRequester(host.tabs.getValue(id))
                                .panelMotion(host, id, Handle.Tab)
                                .testTag("tab-$id").semantics { selected = active == id; role = Role.Tab }) {
                            panel.icon?.let { it(color); Spacer(Modifier.width(6.dp)) }
                            Text(panel.title, color = color, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                Spacer(Modifier.weight(1f).height(48.dp).testTag("title-$active")
                    .panelMotion(host, active, Handle.Title))
            }
            if (host.store.canUndo && compact) {
                IconButton(onClick = host.store::undo, modifier = Modifier.semantics { contentDescription = host.labels.undo }) {
                    Text("↶", color = t.foreground, fontSize = 21.sp)
                }
            }
            Actions(host, active)
        }
        val focused = host.panes.size > 1 && active == host.store.focus
        HorizontalDivider(color = if (focused) t.accent else t.muted.copy(alpha = 0.18f))
        Box(Modifier.fillMaxSize()) { key(active) { host.content(active) } }
    }
}

@Composable
internal fun PanelSwitcher(host: Host) {
    val store = host.store
    val t = host.theme
    BoxWithConstraints(Modifier.fillMaxWidth().background(t.surface)) {
        val itemWidth = (maxWidth / store.order.size).coerceAtLeast(64.dp)
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 5.dp)) {
            for (id in store.order) key(id) {
                val p = store.panel(id)
                val color = if (id == store.focus) t.accent else t.muted
                Surface(
                    onClick = { store.select(id) },
                    color = if (id == store.focus) t.accent.copy(alpha = 0.10f) else Color.Transparent,
                    shape = RoundedCornerShape(t.radius),
                    modifier = Modifier.width(itemWidth).heightIn(min = 56.dp)
                        .panelMotion(host, id, Handle.Switch).testTag("switch-$id").semantics {
                            selected = id == store.focus
                            role = Role.Tab
                        }
                ) {
                    Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                        p.icon?.invoke(color)
                        Spacer(Modifier.height(4.dp))
                        Text(p.title, color = color, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}
