package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlin.math.roundToInt

@Composable
internal fun PanelCard(host: Host, tabs: List<String>, active: String, compact: Boolean, modifier: Modifier) {
    val t = host.theme
    Column(modifier.clip(RoundedCornerShape(t.radius)).background(t.surface)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).horizontalScroll(rememberScrollState())) {
                for (id in tabs) {
                    val panel = host.store.panel(id)
                    val color = if (id == active) t.accent else t.muted
                    TextButton(onClick = { if (!compact) host.store.select(id) },
                        modifier = Modifier.heightIn(min = 48.dp).semantics { selected = active == id }) {
                        panel.icon?.let { it(color); Spacer(Modifier.width(6.dp)) }
                        Text(panel.title, color = color, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            if (host.store.canUndo && compact) {
                IconButton(onClick = host.store::undo, modifier = Modifier.semantics { contentDescription = host.labels.undo }) {
                    Text("↶", color = t.foreground, fontSize = 21.sp)
                }
            }
            Actions(host, active)
        }
        HorizontalDivider(color = t.muted.copy(alpha = 0.18f))
        Box(Modifier.fillMaxSize()) { key(active) { host.content(active) } }
    }
}

@Composable
internal fun PanelSwitcher(host: Host) {
    val store = host.store
    val t = host.theme
    var dragged by remember { mutableStateOf<String?>(null) }
    var delta by remember { mutableFloatStateOf(0f) }
    BoxWithConstraints(Modifier.fillMaxWidth().background(t.surface)) {
        val itemWidth = (maxWidth / store.order.size).coerceAtLeast(64.dp)
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 5.dp)) {
            store.order.forEachIndexed { index, id ->
                val p = store.panel(id)
                val color = if (id == store.focus) t.accent else t.muted
                val drag = if (!p.policy.move || !p.policy.drag) Modifier else
                    Modifier.pointerInput(store.order, itemWidth) {
                        detectDragGesturesAfterLongPress(
                            onDragStart = { dragged = id; delta = 0f },
                            onDragCancel = { dragged = null },
                            onDragEnd = {
                                val steps = (delta / itemWidth.toPx()).roundToInt()
                                store.reorder(id, (index + steps).coerceIn(store.order.indices), drag = true)
                                dragged = null
                            }
                        ) { change, amount -> change.consume(); delta += amount.x }
                    }
                Surface(
                    onClick = { store.select(id) },
                    color = when (id) {
                        dragged -> t.canvas
                        store.focus -> t.accent.copy(alpha = 0.10f)
                        else -> Color.Transparent
                    },
                    shape = RoundedCornerShape(t.radius),
                    modifier = Modifier.width(itemWidth).heightIn(min = 56.dp)
                        .zIndex(if (dragged == id) 2f else 0f)
                        .offset(x = if (id == dragged) with(androidx.compose.ui.platform.LocalDensity.current) { delta.toDp() } else 0.dp)
                        .then(drag).testTag("switch-$id").semantics {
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
