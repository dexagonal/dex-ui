package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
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
    change: (Float) -> Unit) {
    if (!enabled) { Spacer(modifier); return }
    var delta by remember { mutableFloatStateOf(0f) }
    val scale = LocalDensity.current.density
    val current by rememberUpdatedState(change)
    val stops = remember(guides, span) { guides + listOf(span / 2, span / 3, 2 * span / 3) }
    fun snap(value: Float) = snappedOffset(value, low, high, stops)
    Box(modifier.zIndex(2f).semantics {
        contentDescription = host.labels.resize
        progressBarRangeInfo = ProgressBarRangeInfo(offset / span, 0f..1f)
        setProgress { current(snap(it * span) / span); true }
    }.pointerInput(offset, span, low, high, stops) {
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
        a.Part(PanelPart.Divider,PanelGroup(host.panes,host.store.focus),label = host.labels.resize) {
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
