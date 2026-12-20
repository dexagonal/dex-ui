package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.*
import androidx.compose.ui.unit.dp

@Composable
fun panelTheme(): PanelTheme {
    val colors = MaterialTheme.colorScheme
    return PanelTheme(colors.surface, colors.surfaceContainer, colors.onSurface,
        colors.onSurfaceVariant, colors.primary)
}

/** Host content is application-owned. Keep drafts and active resources keyed by ID. */
@Composable
fun PanelWorkspace(
    store: PanelStore,
    modifier: Modifier = Modifier,
    theme: PanelTheme = panelTheme(),
    labels: PanelText = PanelText(),
    content: @Composable (String) -> Unit
) {
    var single by rememberSaveable { mutableStateOf(false) }
    var pair by rememberSaveable { mutableStateOf<String?>(null) }
    var sheet by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(store.focus) { if (store.focus == pair) pair = null }
    BoxWithConstraints(modifier.background(theme.canvas).onPreviewKeyEvent {
        if (!it.isAltPressed || !it.isShiftPressed || it.type != KeyEventType.KeyDown) false
        else when (it.key) {
            Key.Z -> { store.undo(); true }
            Key.DirectionRight, Key.DirectionLeft -> {
                val delta = if (it.key == Key.DirectionRight) 1 else -1
                val index = (store.order.indexOf(store.focus) + delta).mod(store.order.size)
                store.select(store.order[index])
            }
            else -> false
        }
    }) {
        val width = maxWidth
        val height = maxHeight
        val compare = width >= 600.dp && height >= 300.dp
        val wide = width >= 730.dp && height >= 410.dp
        val projection = remember(store, store.revision, width, height, theme.gap) {
            if (wide) store.project(width.value, height.value, theme.gap.value) else null
        }
        val host = Host(store, theme, labels, compare, wide, content,
            show = { single = it; pair = null },
            compare = { active, other -> store.select(active); pair = other },
            inspect = { sheet = it })
        if (projection != null && !projection.compact && !single && pair == null) {
            Dock(host, projection)
        } else {
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f)) {
                    val secondary = pair?.takeIf { id -> id != store.focus && compare && store.order.contains(id) &&
                        store.panel(id).policy.minWidth + store.panel(store.focus).policy.minWidth + theme.gap.value <= width.value }
                    if (secondary != null) Compare(host, width.value, secondary)
                    else PanelCard(host, listOf(store.focus), store.focus, compact = true, Modifier.fillMaxSize())
                }
                PanelSwitcher(host)
            }
        }
        sheet?.let { id -> PanelSheet(host, id) { sheet = null } }
    }
}

internal class Host(
    val store: PanelStore,
    val theme: PanelTheme,
    val labels: PanelText,
    val canPair: Boolean,
    val wide: Boolean,
    val content: @Composable (String) -> Unit,
    val show: (Boolean) -> Unit,
    val compare: (String, String) -> Unit,
    val inspect: (String) -> Unit
)

private fun Frame.position() = Modifier.absoluteOffset(x.dp, y.dp).size(width.dp, height.dp)

@Composable
private fun Dock(host: Host, projection: Projection) {
    Box(Modifier.fillMaxSize()) {
        for (group in projection.groups) key(group.active) {
            PanelCard(host, group.tabs, group.active, false, group.frame.position())
        }
        for (split in projection.dividers) key(split.path) {
            ResizeHandle(host, split.horizontal, split.offset, split.low, split.high,
                split.span, split.enabled, split.frame.position()) {
                host.store.resize(split.path, it.toDouble())
            }
        }
    }
}

@Composable
private fun Compare(host: Host, width: Float, second: String) {
    var ratio by rememberSaveable { mutableFloatStateOf(0.54f) }
    val first = host.store.focus
    val p = host.store.panel(first).policy
    val q = host.store.panel(second).policy
    val span = width - host.theme.gap.value
    val left = (span * ratio).coerceIn(p.minWidth.toFloat(), span - q.minWidth)
    Row(Modifier.fillMaxSize()) {
        PanelCard(host, listOf(first), first, true, Modifier.width(left.dp).fillMaxHeight())
        ResizeHandle(host, true, left, p.minWidth.toFloat(), span-q.minWidth, span, p.resize && q.resize,
            Modifier.width(host.theme.gap).fillMaxHeight()) { ratio = it }
        PanelCard(host, listOf(second), second, true, Modifier.weight(1f).fillMaxHeight())
    }
}
