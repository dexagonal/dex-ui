package com.dexagonal.panels

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.input.InputMode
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

/** The current panel instance. Use as the key for independent view state. */
val LocalPanelViewId = staticCompositionLocalOf<String> { error("No active panel") }

/** The content factory receives the registered source ID, including for copies. */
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
    LaunchedEffect(store.focus, store.order, pair) {
        if (pair !in store.order) pair = null
        if (sheet !in store.order) sheet = null
        if (store.focus != pair) pairAnchor = store.focus
    }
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
        val scope = rememberCoroutineScope()
        val preview = remember(store, dock, appearance) { StripPreview(scope) }
        DisposableEffect(preview) { onDispose { preview.dismiss() } }
        SideEffect { drag.update(dock, scale, design) }
        val backdrop = workspaceBackground(design)
        val first = if (store.focus == pair) pairAnchor ?: store.focus else store.focus
        val second = pair?.takeIf { id ->
            id != first && compare && id in store.order && first in store.order &&
                store.panel(id).policy.minWidth + store.panel(first).policy.minWidth + theme.gap.value <= width.value
        }
        val panes = dock?.paneOrder ?: if (second != null) listOf(first, second) else listOf(store.focus)
        val host = Host(store, theme, labels, design, backdrop, compare, wide, dock, preview, drag, content, panes, tabs,
            focusTab = { id -> if (store.focus != id) store.select(id); requestedTab = id },
            show = { single = it; pair = null },
            compare = { active, other -> store.select(active); pairAnchor = active; pair = other },
            inspect = { sheet = it })
        Box(Modifier.fillMaxSize().onPreviewKeyEvent { event ->
            if (event.key == Key.Escape && drag.current != null) { drag.clear(); true }
            else if (event.key == Key.Escape && preview.id != null) { preview.dismiss(); true }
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
            sheet?.takeIf { it in store.order }?.let { id -> PanelSheet(host, id) { sheet = null } }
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
    val dock: Projection?,
    val preview: StripPreview,
    val drag: PanelDrag,
    val content: @Composable (String) -> Unit,
    val panes: List<String>,
    val tabs: MutableMap<String, FocusRequester>,
    val focusTab: (String) -> Unit,
    val show: (Boolean) -> Unit,
    val compare: (String, String) -> Unit,
    val inspect: (String) -> Unit
) {
    val docked get() = dock != null

    @Composable
    fun Body(id: String) {
        key(id) {
            CompositionLocalProvider(LocalPanelViewId provides id) { content(store.source(id)) }
        }
    }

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
        val preview = host.preview
        if (preview.id != null) {
            Box(Modifier.matchParentSize().zIndex(5f).pointerInput(preview) {
                detectTapGestures { preview.dismiss() }
            })
        }
        for (group in projection.groups) key(group.active) {
            val showing = preview.id?.takeIf { it in group.tabs && group.overlay != null }
            val frame = Modifier.position(group.overlay ?: group.frame)
            val placement = when {
                showing != null -> frame.zIndex(7f).previewInput(host)
                group.collapsed != null -> frame.unplaced()
                group.floating -> frame.zIndex(4f)
                else -> frame
            }
            PanelCard(host, group.tabs, group.active, false,
                placement, floating = group.floating, collapsed = group.collapsed, showing = showing)
            if (group.collapsed != null) {
                val context = PanelGroup(group.tabs, group.active, collapsed = group.collapsed)
                val style = host.appearance.resolve(context, host.store.source(group.active))
                val rail = Modifier.position(group.frame).zIndex(if (preview.id == null) 0f else 6f)
                PanelSurface(host, context, style, rail) {
                    PanelRail(host, context, side = group.collapsed == PanelAxis.X)
                }
            }
        }
        for (split in projection.dividers) key(split.path) {
            ResizeHandle(host, split.horizontal, split.offset, split.low, split.high,
                split.span, split.enabled, Modifier.position(split.frame).testTag("divider-${split.path}"),
                guides = remember(split, projection) { split.guides(projection.dividers) },
                toggle = split.toggle) {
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
