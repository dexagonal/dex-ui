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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun PanelSwitcher(host: Host) {
    val store = host.store
    val t = host.theme
    val group = PanelGroup(store.order, store.focus, compact = true)
    BoxWithConstraints(Modifier.fillMaxWidth().background(t.surface)) {
        val itemWidth = (maxWidth / store.order.size).coerceAtLeast(64.dp)
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 5.dp)) {
            for (id in store.order) key(id) {
                val p = store.panel(id)
                val h = host.appearance.resolve(group, p.source).header
                val color = if (id == store.focus) h.color ?: t.accent else h.inactive ?: t.muted
                Surface(
                    onClick = { store.select(id) },
                    color = if (id == store.focus) h.selection ?: t.accent.copy(alpha = 0.10f) else Color.Transparent,
                    shape = RoundedCornerShape(if (h.tabStyle == TabStyle.Pill) 28.dp else t.radius),
                    modifier = Modifier.width(itemWidth).heightIn(min = 56.dp)
                        .panelMotion(host, id, Handle.Switch, h.drag.tabsEnabled).testTag("switch-$id").semantics {
                            if (host.appearance.component != null) contentDescription = p.title
                            selected = id == store.focus
                            role = Role.Tab
                        }
                ) {
                    host.appearance.Part(PanelPart.Tab, group, id, p.title) {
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
}
