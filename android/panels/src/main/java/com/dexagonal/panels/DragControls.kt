package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex

@Composable
internal fun Modifier.panelMotion(host: Host, id: String, kind: Handle, enabled: Boolean = true): Modifier {
    val drag = host.drag
    val policy = host.store.panel(id).policy
    var origin by remember { mutableStateOf(Offset.Zero) }
    val targets = when (kind) {
        Handle.Tab -> drag.tabs
        Handle.Switch -> drag.switches
        else -> null
    }
    DisposableEffect(targets, id, kind) {
        onDispose { targets?.remove(id) }
    }
    val measured = onGloballyPositioned { coordinates ->
        origin = coordinates.positionInRoot()
        targets?.put(id, coordinates.boundsInRoot())
    }
    if (!enabled || kind == Handle.Corner && !policy.resize || kind != Handle.Corner && (!policy.move || !policy.drag)) {
        return measured
    }
    return measured.pointerInput(id, kind, host.store.revision, host.docked, drag) {
        val begin: (Offset) -> Unit = { drag.begin(id, kind, origin + it) }
        val onDrag: (PointerInputChange, Offset) -> Unit = { change, _ ->
            change.consume()
            drag.move(origin + change.position)
        }
        try {
            if (kind == Handle.Tab || kind == Handle.Switch) {
                detectDragGesturesAfterLongPress(begin, drag::commit, drag::clear, onDrag)
            } else {
                detectDragGestures(begin, drag::commit, drag::clear, onDrag)
            }
        } finally {
            if (drag.current?.id == id && drag.current?.handle == kind) drag.clear()
        }
    }
}

@Composable
internal fun DragLayer(host: Host) {
    val drag = host.drag
    val motion = drag.current ?: return
    // A keyboard edit can close the dragged copy before pointer disposal.
    if (motion.revision != host.store.revision) return
    val drop = drag.preview(motion)
    val color = host.appearance.dropColor ?: host.theme.accent
    val density = LocalDensity.current
    val origin = drag.bounds.topLeft
    val hint = if (drop?.panel == null) "" else " · " + (host.labels.edgeNames[drop.edge] ?: drop.edge.name)
    val label = host.store.panel(motion.id).title + hint
    Box(Modifier.fillMaxSize().zIndex(8f).clearAndSetSemantics {}) {
        if (drop != null) {
            val shape = RoundedCornerShape(host.appearance.dropRadius.bounded(host.theme.radius.value,128f))
            val group = PanelGroup(listOf(motion.id), motion.id, compact = !host.docked)
            Box(Modifier.placement(drop.rect, origin)) {
                host.appearance.Part(PanelPart.DropIndicator, group, label = label) {
                    Box(Modifier.fillMaxSize().background(color.copy(alpha = host.appearance.dropOpacity.bounded(0.14f,1f)), shape)
                        .border(2.dp, color, shape))
                }
            }
        }
        val x = with(density) { (motion.point.x - origin.x).toDp() + 10.dp }
            .coerceIn(0.dp, (with(density) { drag.bounds.width.toDp() } - 175.dp).coerceAtLeast(0.dp))
        val y = with(density) { (motion.point.y - origin.y).toDp() - 58.dp }
            .coerceIn(0.dp, (with(density) { drag.bounds.height.toDp() } - 52.dp).coerceAtLeast(0.dp))
        Text(label, color = MaterialTheme.colorScheme.onPrimary,
            style = MaterialTheme.typography.labelLarge, maxLines = 1,
            modifier = Modifier.absoluteOffset(x, y).widthIn(max = 175.dp)
                .background(color, RoundedCornerShape(10.dp)).padding(12.dp))
    }
}

@Composable
private fun Modifier.placement(rect: Rect, origin: Offset) = with(LocalDensity.current) {
    absoluteOffset((rect.left - origin.x).toDp(), (rect.top - origin.y).toDp())
        .size(rect.width.toDp(), rect.height.toDp())
}
