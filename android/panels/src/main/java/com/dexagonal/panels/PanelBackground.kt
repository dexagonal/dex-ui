package com.dexagonal.panels

import android.animation.ValueAnimator
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics

class PanelBackgroundContext internal constructor(
    val motion: Boolean, val transparency: Boolean, private val time: State<Float>
) {
    /** Read this from drawBehind to redraw without recomposing the workspace. */
    val seconds get() = time.value
    internal var shaderFailed by mutableStateOf(false)
}

class PanelBackground(
    val fps: Int = 0,
    val content: @Composable (PanelBackgroundContext) -> Unit
) {
    companion object {
        val Aurora by lazy { shader(auroraSource) }
        /** AGSL on API 33+. Invalid programs, power saving and older systems use the static brush. */
        fun shader(source: String, fps: Int = 24, fallback: Brush = Brush.linearGradient(
            listOf(Color(0xFF141233), Color(0xFF5340B8), Color(0xFF237498), Color(0xFF22133E))
        )) = PanelBackground(if (Build.VERSION.SDK_INT >= 33) fps else 0) { ctx ->
            Box(Modifier.fillMaxSize().background(fallback))
            if (Build.VERSION.SDK_INT >= 33 && ctx.motion && ctx.transparency) {
                ShaderLayer(source, ctx)
            }
        }
    }
}

internal class Backdrop(val layer: GraphicsLayer) {
    var position by mutableStateOf(Offset.Zero)
}

@Composable
internal fun PanelAppearance.effective(): PanelAppearance {
    if (reducedMotion || lowPower) return this
    if (background == null && component == null && defaults.border == PanelBorder() &&
        panels.isEmpty() && group == null && workspace == null) return this
    val context = LocalContext.current
    val power = remember(context) { context.getSystemService(PowerManager::class.java) }
    var saving by remember(power) { mutableStateOf(power.isPowerSaveMode) }
    DisposableEffect(context) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                saving = power.isPowerSaveMode
            }
        }
        context.registerReceiver(receiver, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED))
        onDispose { context.unregisterReceiver(receiver) }
    }
    return if (saving || !ValueAnimator.areAnimatorsEnabled()) copy(reducedMotion = true) else this
}

/** Record only the background, once. Never capture text, controls or another panel in the blur pass. */
@Composable
internal fun workspaceBackground(appearance: PanelAppearance): Backdrop? {
    val spec = appearance.background ?: return null
    val motion = !appearance.reducedMotion && !appearance.lowPower && !appearance.reducedTransparency
    val seconds = remember(spec, motion) { mutableFloatStateOf(0f) }
    val ctx = remember(spec, motion, appearance.reducedTransparency) {
        PanelBackgroundContext(motion, !appearance.reducedTransparency, seconds)
    }
    if (motion && spec.fps > 0 && !ctx.shaderFailed) {
        LaunchedEffect(ctx) {
            val clock = FrameClock(spec.fps, withInfiniteAnimationFrameNanos { it })
            var elapsed = 0L
            while (true) withInfiniteAnimationFrameNanos { now ->
                val delta = clock.elapsedNanos(now)
                if (delta > 0) {
                    elapsed += delta
                    seconds.floatValue = elapsed / 1e9f
                }
            }
        }
    }
    val clipped = appearance.clipBackgroundToPanels
    val backdrop = if (clipped || Build.VERSION.SDK_INT >= 31 && !appearance.reducedTransparency) {
        val layer = rememberGraphicsLayer()
        remember(layer) { Backdrop(layer) }
    } else null
    val modifier = Modifier.fillMaxSize().clearAndSetSemantics {}
    Box(if (backdrop == null) modifier else modifier
        .onGloballyPositioned { backdrop.position = it.positionInRoot() }
        .drawWithContent {
            backdrop.layer.record { this@drawWithContent.drawContent() }
            // In clipped mode the surfaces draw this layer through their own
            // native shapes. The shader still runs once in workspace coordinates.
            if (!clipped) drawLayer(backdrop.layer)
        }) { spec.content(ctx) }
    return backdrop
}
