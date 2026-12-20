package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.zIndex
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
    settings: (() -> Unit)? = null,
    content: @Composable (String) -> Unit
) {
    var single by rememberSaveable { mutableStateOf(false) }
    var pair by rememberSaveable { mutableStateOf<String?>(null) }
    var sheet by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(store.focus) { if (store.focus == pair) pair = null }
    val requester = remember { FocusRequester() }
    val drag = remember(store) { PanelDrag(store) }
    val scale = LocalDensity.current.density
    LaunchedEffect(requester) { requester.requestFocus() }
    BoxWithConstraints(modifier.background(theme.canvas)
        .onGloballyPositioned {
            val rect = it.boundsInRoot()
            if (rect != drag.bounds) drag.clear()
            drag.bounds = rect
        }
        .onPreviewKeyEvent {
            if (it.key == Key.Escape && drag.current != null) { drag.clear(); true }
            else store.handleKey(it, settings)
        }
        .focusRequester(requester).focusable()) {
        val width = maxWidth
        val height = maxHeight
        val compare = width >= 600.dp && height >= 300.dp
        val wide = width >= 730.dp && height >= 410.dp
        val projection = remember(store, store.revision, width, height, theme.gap) {
            if (wide) store.project(width.value, height.value, theme.gap.value) else null
        }
        val dock = projection?.takeIf { !it.compact && !single && pair == null }
        SideEffect { drag.update(dock, scale) }
        val host = Host(store, theme, labels, compare, wide, dock != null, drag, content,
            show = { single = it; pair = null },
            compare = { active, other -> store.select(active); pair = other },
            inspect = { sheet = it })
        if (dock != null) {
            Dock(host, dock)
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
        DragLayer(host)
        sheet?.let { id -> PanelSheet(host, id) { sheet = null } }
    }
}

internal class Host(
    val store: PanelStore,
    val theme: PanelTheme,
    val labels: PanelText,
    val canPair: Boolean,
    val wide: Boolean,
    val docked: Boolean,
    val drag: PanelDrag,
    val content: @Composable (String) -> Unit,
    val show: (Boolean) -> Unit,
    val compare: (String, String) -> Unit,
    val inspect: (String) -> Unit
)

private fun Modifier.position(frame: Frame) = absoluteOffset(frame.x.dp, frame.y.dp).size(frame.width.dp, frame.height.dp)

@Composable
private fun Dock(host: Host, projection: Projection) {
    Box(Modifier.fillMaxSize()) {
        for (group in projection.groups) key(group.active) {
            if (group.floating) {
                val id = group.active
                Box(Modifier.position(group.frame).shadow(9.dp, RoundedCornerShape(host.theme.radius)).zIndex(4f)) {
                    PanelCard(host, group.tabs, id, false, Modifier.fillMaxSize())
                    if (host.store.panel(id).policy.resize) {
                        Box(Modifier.align(Alignment.BottomEnd).size(48.dp)
                            .panelMotion(host, id, Handle.Corner).testTag("corner-$id")
                            .semantics { contentDescription = host.labels.resize }, contentAlignment = Alignment.Center) {
                            Text("↘", color = host.theme.accent)
                        }
                    }
                }
            } else PanelCard(host, group.tabs, group.active, false, Modifier.position(group.frame))
        }
        for (split in projection.dividers) key(split.path) {
            ResizeHandle(host, split.horizontal, split.offset, split.low, split.high,
                split.span, split.enabled, Modifier.position(split.frame),
                guides = remember(split, projection) { split.guides(projection.dividers) }) {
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
