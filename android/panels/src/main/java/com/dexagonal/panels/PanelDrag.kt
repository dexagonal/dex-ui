package com.dexagonal.panels

import androidx.compose.runtime.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect

internal enum class Handle { Title, Tab, Switch, Corner }

internal data class Motion(
    val id: String, val handle: Handle, val point: Offset, val start: Offset,
    val revision: Int, val original: PanelFrame?
)

internal data class Drop(
    val rect: Rect, val panel: String? = null, val edge: Edge = Edge.Stack,
    val index: Int? = null, val frame: PanelFrame? = null
)

/** Root pixels stay local to the gesture. Only a final command crosses JNI. */
internal class PanelDrag(private val store: PanelStore) {
    private var projection: Projection? = null
    private var density = 1f
    private var appearance = PanelAppearance()
    fun update(dock: Projection?, scale: Float, design: PanelAppearance = PanelAppearance()) {
        appearance = design
        if (projection !== dock || density != scale) clear()
        projection = dock
        density = scale
    }
    var bounds = Rect.Zero
    val tabs = mutableMapOf<String, Rect>()
    val switches = mutableMapOf<String, Rect>()
    var current by mutableStateOf<Motion?>(null)
        private set

    fun begin(id: String, handle: Handle, point: Offset) {
        val p = store.panel(id).policy
        if (handle == Handle.Corner && !p.resize || handle != Handle.Corner && (!p.drag || !p.move)) return
        val frame = if (projection != null && (handle == Handle.Title || handle == Handle.Corner)) store.floating(id) else null
        current = Motion(id, handle, point, point, store.revision, frame)
    }

    fun move(point: Offset) { current = current?.copy(point = point) }
    fun clear() { current = null }

    fun commit() {
        val drag = current ?: return
        clear()
        val drop = preview(drag) ?: return
        when {
            drop.index != null -> store.reorder(drag.id, drop.index, drag = true)
            drop.frame != null -> store.setFrame(drag.id, drop.frame, drag = true)
            drop.panel != null -> store.move(drag.id, drop.panel, drop.edge, drag = true)
        }
    }

    fun preview(drag: Motion): Drop? {
        if (drag.revision != store.revision || bounds.isEmpty) return null
        val point = drag.point
        val dock = projection
        if (dock == null) {
            val item = switches.entries.firstOrNull { it.value.contains(point) } ?: return null
            return Drop(item.value, index = store.order.indexOf(item.key))
        }
        if (drag.original != null) return adjustFloat(drag, drag.original)
        val stack = dock.groups.firstOrNull { !it.floating && it.frame.rect().contains(point) } ?: return null
        val style = appearance.resolve(PanelGroup(stack.tabs, stack.active), store.source(stack.active))
        val r = stack.frame.rect()
        val localX = (point.x - r.left) / density
        val localY = (point.y - r.top) / density
        if (!style.shape.contains(localX, localY, stack.frame.width, stack.frame.height)) return null
        if (style.header.position != HeaderPosition.Hidden) for (tab in stack.tabs) {
            val area = tabs[tab] ?: continue
            if (tab == drag.id || !area.contains(point)) continue
            val after = point.x > area.center.x
            val x = if (after) area.right else area.left
            val marker = Rect(x - density, area.top, x + density, area.bottom)
            return Drop(marker, tab, if (after) Edge.After else Edge.Before)
        }
        val target = if (stack.active != drag.id) stack.active else
            stack.tabs.firstOrNull { it != drag.id } ?: return null
        val border = style.border.width.bounded(0f,16f).value
        val x = (point.x - r.left) / r.width
        val y = (point.y - r.top) / r.height
        return when {
            style.header.contains(localY - border, stack.frame.height - 2*border) -> Drop(r, target)
            x < 0.24 -> Drop(r.copy(right = r.center.x), target, Edge.Left)
            x > 0.76 -> Drop(r.copy(left = r.center.x), target, Edge.Right)
            y < 0.25 -> Drop(r.copy(bottom = r.center.y), target, Edge.Top)
            y > 0.75 -> Drop(r.copy(top = r.center.y), target, Edge.Bottom)
            else -> Drop(r, target)
        }
    }

    private fun Frame.rect() = Rect(bounds.left + x * density, bounds.top + y * density,
        bounds.left + (x + width) * density, bounds.top + (y + height) * density)

    private fun adjustFloat(drag: Motion, original: PanelFrame): Drop? {
        val p = store.panel(drag.id).policy
        val r = projection?.groups?.firstOrNull { it.active == drag.id }?.frame?.rect() ?: return null
        val delta = drag.point - drag.start
        val w = bounds.width.toDouble()
        val h = bounds.height.toDouble()
        val next = if (drag.handle == Handle.Corner) {
            original.copy(
                width = ((r.width + delta.x).coerceAtLeast(p.minWidth * density) / w).coerceAtMost(1 - original.x),
                height = ((r.height + delta.y).coerceAtLeast(p.minHeight * density) / h).coerceAtMost(1 - original.y)
            )
        } else {
            original.copy(
                x = ((r.left - bounds.left + delta.x) / w).coerceIn(0.0, 1 - original.width),
                y = ((r.top - bounds.top + delta.y) / h).coerceIn(0.0, 1 - original.height)
            )
        }
        val left = bounds.left + (next.x * w).toFloat()
        val top = bounds.top + (next.y * h).toFloat()
        return Drop(Rect(left, top, left + (next.width*w).toFloat(), top + (next.height*h).toFloat()), frame = next)
    }
}
