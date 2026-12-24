package com.dexagonal.panels

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp

@Composable
internal fun PanelSurface(host: Host, group: PanelGroup, style: PanelStyle, modifier: Modifier,
                          backdrop: Backdrop? = host.backdrop, content: @Composable () -> Unit) {
    val a = host.appearance
    val b = style.border
    val shape = remember(style.shape, host.theme.radius) { style.shape.native(host.theme.radius) }
    val width = b.width.bounded(0f, 16f)
    val color = b.color ?: host.theme.muted
    val lamp = (b.glowColor ?: host.theme.accent).copy(alpha = 0.5f)
    val interactions = if (b.hoverGlow != null) remember { MutableInteractionSource() } else null
    val hovered = interactions?.collectIsHoveredAsState()?.value == true
    val strength = when {
        b.dragGlow != null && host.drag.current?.id == group.active -> b.dragGlow
        hovered -> b.hoverGlow
        b.focusGlow != null && host.store.focus == group.active -> b.focusGlow
        else -> null
    } ?: b.glow
    val target = strength.bounded(0f, 96f)
    val glow = if (a.reducedMotion || a.lowPower || b.durationMillis <= 0 ||
        b.focusGlow == null && b.hoverGlow == null && b.dragGlow == null) target
        else animateDpAsState(target, tween(b.durationMillis.coerceIn(0,1200)), label = "glow").value

    var frame = if (group.floating && !group.compact) modifier.shadow(9.dp, shape, clip = false) else modifier
    if (interactions != null) frame = frame.hoverable(interactions)
    if (b.shadowRadius > 0.dp) frame = frame.dropShadow(shape, Shadow(b.shadowRadius.bounded(0f,96f), b.shadow))
    if (glow > 0.dp) frame = frame.dropShadow(shape, Shadow(glow, lamp))
    if (width > 0.dp) frame = frame.border(width, color, shape)
    Box(frame.clip(shape)) {
        val m = style.material
        if (backdrop != null && (m.frosted || a.clipBackgroundToPanels && !group.floating && m.alpha < 1f)) {
            PanelBackdrop(backdrop, m)
        }
        val tint = m.tint ?: host.theme.surface
        val sheen = m.highlight.bounded(if (m.frosted) 0.16f else 0f, 1f)
        Box(Modifier.matchParentSize().background(tint.copy(alpha = m.alpha)))
        if (sheen > 0f) Box(Modifier.matchParentSize().background(Brush.linearGradient(
            listOf(Color.White.copy(alpha = sheen), Color.Transparent))))
        if (a.component != null) {
            Box(Modifier.matchParentSize().clearAndSetSemantics {}) {
                a.Part(PanelPart.Surface, group) {}
            }
        }
        if (b.innerGlow > 0.dp) Box(Modifier.matchParentSize().innerShadow(shape, Shadow(b.innerGlow.bounded(0f,96f),lamp)))
        Box(Modifier.padding(width)) { content() }
    }
}

@Composable
private fun BoxScope.PanelBackdrop(backdrop: Backdrop, m: PanelMaterial) {
    var position by remember { mutableStateOf(Offset.Zero) }
    var layer = Modifier.matchParentSize()
        .onGloballyPositioned { position = it.positionInRoot() }
    if (m.frosted && android.os.Build.VERSION.SDK_INT >= 31) {
        val matrix = remember(m.saturation) {
            ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(m.saturation.bounded(1.3f,4f)) })
        }
        layer = layer.graphicsLayer {
            val radius = m.radius.toPx()
            renderEffect = if (radius > 0f) BlurEffect(radius, radius, TileMode.Clamp) else null
            colorFilter = matrix
        }
    }
    Box(layer.drawBehind {
        val origin = backdrop.position - position
        translate(origin.x, origin.y) { drawLayer(backdrop.layer) }
    })
}
