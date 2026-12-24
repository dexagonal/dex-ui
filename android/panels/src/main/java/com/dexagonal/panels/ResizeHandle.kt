package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlin.math.abs

internal fun snappedOffset(value: Float, low: Float, high: Float, stops: List<Float>): Float {
    val offset = value.coerceIn(low, high)
    var distance = Float.POSITIVE_INFINITY
    var best = offset
    for (stop in stops) {
        val delta = abs(offset - stop)
        if (delta <= 5 && delta < distance && stop in low..high) {
            distance = delta
            best = stop
        }
    }
    return best
}

@Composable
internal fun ResizeHandle(host: Host, horizontal: Boolean, offset: Float, low: Float, high: Float,
    span: Float, enabled: Boolean, modifier: Modifier, guides: List<Float> = emptyList(),
    toggle: String? = null, change: (Float) -> Unit) {
    if (!enabled && toggle == null) { Spacer(modifier); return }
    var delta by remember { mutableFloatStateOf(0f) }
    val scale = LocalDensity.current.density
    val current by rememberUpdatedState(change)
    val latest by rememberUpdatedState(host)
    val stops = remember(guides, span) { guides + listOf(span / 2, span / 3, 2 * span / 3) }
    fun snap(value: Float) = snappedOffset(value, low, high, stops)
    val label = if (enabled) host.labels.resize else host.labels.expandGroup
    Box(modifier.zIndex(2f).semantics {
        contentDescription = label
        if (enabled) {
            progressBarRangeInfo = ProgressBarRangeInfo(offset / span, 0f..1f)
            setProgress { current(snap(it * span) / span); true }
        }
        if (toggle != null) {
            val action = if (enabled) host.labels.collapseGroup else host.labels.expandGroup
            customActions = listOf(CustomAccessibilityAction(action) { host.toggleGroup(toggle) })
        }
    }.pointerInput(toggle) {
        if (toggle != null) detectTapGestures(onDoubleTap = { latest.toggleGroup(toggle) })
    }.pointerInput(enabled, offset, span, low, high, stops) {
        if (!enabled) return@pointerInput
        detectDragGestures(
            onDragEnd = { current(snap(offset+delta) / span); delta = 0f },
            onDragCancel = { delta = 0f }
        ) { c, amount ->
            c.consume()
            delta += (if (horizontal) amount.x else amount.y) / scale
        }
    }, contentAlignment = Alignment.Center) {
        val a = host.appearance
        val tint = a.dividerColor ?: host.theme.muted.copy(alpha = 0.6f)
        val thickness = a.dividerThickness.bounded(4f,24f)
        a.Part(PanelPart.Divider,PanelGroup(host.panes,host.store.focus),label = label) {
            Box(Modifier.size(if (horizontal) thickness else 32.dp,if (horizontal) 32.dp else thickness)
                .background(tint, CircleShape))
        }
        if (delta != 0f) {
            val shift = (snap(offset+delta)-offset).dp
            val preview = if (horizontal) Modifier.offset(x=shift).width(3.dp).fillMaxHeight()
                else Modifier.offset(y=shift).height(3.dp).fillMaxWidth()
            Box(preview.background(host.theme.accent))
        }
    }
}
