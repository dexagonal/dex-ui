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
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.input.InputMode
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
    appearance: PanelAppearance = PanelAppearance(),
    content: @Composable (String) -> Unit
) {
    val design = appearance.effective()
    var single by rememberSaveable { mutableStateOf(false) }
    var pair by rememberSaveable { mutableStateOf<String?>(null) }
    var sheet by rememberSaveable { mutableStateOf<String?>(null) }
    var pairAnchor by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(store.focus, pair) { if (store.focus != pair) pairAnchor = store.focus }
    val tabs = remember(store) { mutableMapOf<String, FocusRequester>() }
    var requestedTab by remember(store) { mutableStateOf<String?>(null) }
    val requester = remember { FocusRequester() }
    val drag = remember(store) { PanelDrag(store) }
    val scale = LocalDensity.current.density
    val inputMode = LocalInputModeManager.current
    BoxWithConstraints(modifier.background(theme.canvas)
        .onGloballyPositioned {
            val rect = it.boundsInRoot()
            if (rect != drag.bounds) drag.clear()
            drag.bounds = rect
        }) {
        val width = maxWidth
        val height = maxHeight
        val compare = width >= 600.dp && height >= 300.dp
        val wide = width >= 730.dp && height >= 410.dp
        val projection = remember(store, store.revision, width, height, theme.gap) {
            if (wide) store.project(width.value, height.value, theme.gap.value) else null
        }
        val dock = projection?.takeIf { !it.compact && !single && pair == null }
        SideEffect { drag.update(dock, scale, design) }
        val backdrop = workspaceBackground(design)
        val first = if (store.focus == pair) pairAnchor ?: store.focus else store.focus
        val second = pair?.takeIf { id ->
            id != first && compare && id in store.order && first in store.order &&
                store.panel(id).policy.minWidth + store.panel(first).policy.minWidth + theme.gap.value <= width.value
        }
        val panes = dock?.paneOrder ?: if (second != null) listOf(first, second) else listOf(store.focus)
        val host = Host(store, theme, labels, design, backdrop, compare, wide, dock != null, drag, content, panes, tabs,
            focusTab = { id -> store.select(id); requestedTab = id },
            show = { single = it; pair = null },
            compare = { active, other -> store.select(active); pairAnchor = active; pair = other },
            inspect = { sheet = it })
        Box(Modifier.fillMaxSize().onPreviewKeyEvent { event ->
            if (event.key == Key.Escape && drag.current != null) { drag.clear(); true }
            else host.handleKey(event, settings)
        }.focusRequester(requester).focusable()) {
            LaunchedEffect(requester) { requester.requestFocus() }
            // In compact mode the new tab only exists after selection has recomposed.
            LaunchedEffect(requestedTab) {
                val id = requestedTab ?: return@LaunchedEffect
                if (id == store.focus) {
                    inputMode.requestInputMode(InputMode.Keyboard)
                    // Replacing a whole header can remove the library's tab.
                    (tabs[id] ?: requester).requestFocus()
                }
                requestedTab = null
            }
            if (dock != null) {
                Dock(host, dock)
            } else {
                Column(Modifier.fillMaxSize()) {
                    Box(Modifier.weight(1f)) {
                        if (second != null) Compare(host, width.value, first, second)
                        else PanelCard(host, listOf(store.focus), store.focus, compact = true, Modifier.fillMaxSize())
                    }
                    PanelSwitcher(host)
                }
            }
            DragLayer(host)
            sheet?.let { id -> PanelSheet(host, id) { sheet = null } }
        }
    }
}

internal class Host(
    val store: PanelStore,
    val theme: PanelTheme,
    val labels: PanelText,
    val appearance: PanelAppearance,
    val backdrop: Backdrop?,
    val canPair: Boolean,
    val wide: Boolean,
    val docked: Boolean,
    val drag: PanelDrag,
    val content: @Composable (String) -> Unit,
    val panes: List<String>,
    val tabs: MutableMap<String, FocusRequester>,
    val focusTab: (String) -> Unit,
    val show: (Boolean) -> Unit,
    val compare: (String, String) -> Unit,
    val inspect: (String) -> Unit
) {
    fun focusPane(from: String, next: Boolean): Boolean {
        val index = panes.indexOf(from)
        if (panes.size < 2 || index < 0) return false
        val target = panes[(index + if (next) 1 else -1).mod(panes.size)]
        focusTab(target)
        return true
    }
}

private fun Modifier.position(frame: Frame) = absoluteOffset(frame.x.dp, frame.y.dp).size(frame.width.dp, frame.height.dp)

@Composable
private fun Dock(host: Host, projection: Projection) {
    Box(Modifier.fillMaxSize()) {
        for (group in projection.groups) key(group.active) {
            if (group.floating) {
                val id = group.active
                Box(Modifier.position(group.frame).shadow(9.dp, RoundedCornerShape(host.theme.radius)).zIndex(4f)) {
                    PanelCard(host, group.tabs, id, false, Modifier.fillMaxSize(), floating = true)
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
private fun Compare(host: Host, width: Float, first: String, second: String) {
    var ratio by rememberSaveable { mutableFloatStateOf(0.54f) }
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
