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

@Composable
internal fun ResizeHandle(host: Host, horizontal: Boolean, offset: Float, low: Float, high: Float,
    span: Float, enabled: Boolean, modifier: Modifier, change: (Float) -> Unit) {
    if (!enabled) { Spacer(modifier); return }
    var delta by remember { mutableFloatStateOf(0f) }
    val scale = LocalDensity.current.density
    val current by rememberUpdatedState(change)
    fun snap(value: Float) = (if (abs(value - span/2) < 6) span/2 else value).coerceIn(low,high)
    Box(modifier.zIndex(2f).semantics {
        contentDescription = host.labels.resize
        progressBarRangeInfo = ProgressBarRangeInfo(offset / span, 0f..1f)
        setProgress { current(snap(it * span) / span); true }
    }.pointerInput(offset,span,low,high) {
        detectDragGestures(
            onDragEnd = { current(snap(offset+delta) / span); delta = 0f },
            onDragCancel = { delta = 0f }
        ) { c, amount ->
            c.consume()
            delta += (if (horizontal) amount.x else amount.y) / scale
        }
    }, contentAlignment = Alignment.Center) {
        val tint = host.theme.muted.copy(alpha = 0.6f)
        Box(Modifier.size(if (horizontal) 4.dp else 32.dp, if (horizontal) 32.dp else 4.dp)
            .background(tint, CircleShape))
        if (delta != 0f) {
            val shift = (snap(offset+delta)-offset).dp
            val preview = if (horizontal) Modifier.offset(x=shift).width(3.dp).fillMaxHeight()
                else Modifier.offset(y=shift).height(3.dp).fillMaxWidth()
            Box(preview.background(host.theme.accent))
        }
    }
}
