package com.dexagonal.panels

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Register only focus targets actually composed by the host's header. */
@Composable
internal fun Modifier.panelFocus(host: Host, id: String): Modifier {
    val targets = host.tabs
    val target = remember { FocusRequester() }
    DisposableEffect(targets, id, target) {
        targets[id] = target
        onDispose { if (targets[id] === target) targets.remove(id) }
    }
    return focusRequester(target)
}

@Composable
internal fun HeaderBar(separator: HeaderSeparator, color: Color, bottom: Boolean = false,
                      content: @Composable () -> Unit) {
    val line: @Composable () -> Unit = {
        if (separator.extent > 0.dp) {
            HorizontalDivider(thickness = separator.extent, color = separator.color ?: color)
        }
    }
    Column(Modifier.fillMaxWidth()) {
        if (bottom) line()
        content()
        if (!bottom) line()
    }
}

@Composable
internal fun PanelCard(host: Host, tabs: List<String>, active: String, compact: Boolean, modifier: Modifier,
                       floating: Boolean = false, collapsed: PanelAxis? = null, showing: String? = null) {
    val group = PanelGroup(tabs, active, compact, floating, collapsed)
    val style = host.appearance.resolve(group, host.store.source(showing ?: active))
    val position = style.header.position
    val focused = host.panes.size > 1 && active == host.store.focus
    val line = if (focused) host.theme.accent else host.theme.muted.copy(alpha = 0.18f)
    PanelSurface(host, group, style, modifier) {
        Column(Modifier.fillMaxSize()) {
            if (showing != null) {
                HeaderBar(style.header.separator, line) { PreviewHeader(host, showing) }
            } else if (position == HeaderPosition.Top && collapsed == null) {
                HeaderBar(style.header.separator, line) { Header(host, group, style.header) }
            }
            val focus = if (position == HeaderPosition.Hidden && collapsed == null)
                Modifier.panelFocus(host, active).focusable().semantics {
                    contentDescription = host.store.panel(active).title
                }
                else Modifier
            Box(Modifier.weight(1f).fillMaxWidth().then(focus)) {
                Box(if (showing != null && showing != active) Modifier.unplaced() else Modifier.fillMaxSize()) {
                    host.Body(active)
                }
                if (showing != null && showing != active) host.Body(showing)
                if (floating && host.store.panel(active).policy.resize) {
                    Box(Modifier.align(Alignment.BottomEnd).size(48.dp)
                        .panelMotion(host, active, Handle.Corner).testTag("corner-$active")
                        .semantics { contentDescription = host.labels.resize }, contentAlignment = Alignment.Center) {
                        Text("↘", color = host.theme.accent)
                    }
                }
            }
            if (position == HeaderPosition.Bottom && collapsed == null) {
                HeaderBar(style.header.separator, line, bottom = true) { Header(host, group, style.header) }
            }
        }
    }
}

// Keep the panel's composition, including its view state, while it is off screen.
internal fun Modifier.unplaced() = clearAndSetSemantics {}
    .layout { _, constraints -> layout(constraints.minWidth, constraints.minHeight) {} }

@Composable
private fun Header(host: Host, group: PanelGroup, h: PanelHeader) {
    val id = group.active
    Box(Modifier.fillMaxWidth().height(h.extent).background(h.background ?: Color.Transparent)) {
        host.appearance.Part(PanelPart.Header, group, label = host.store.panel(id).title) {
            Row(Modifier.fillMaxSize().padding(horizontal = h.padding.bounded(0f,80f)),
                verticalAlignment = Alignment.CenterVertically) {
                if (h.grip == Grip.Left) HandleGrip(host,group,h)
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(h.tabGap.bounded(0f,50f))) {
                        for (tab in group.tabs) key(tab) { PanelTab(host, group, tab) }
                    }
                    Spacer(Modifier.weight(1f).fillMaxHeight().testTag("title-$id")
                        .panelMotion(host, id, Handle.Title, h.drag.titleEnabled))
                }
                host.appearance.Part(PanelPart.Actions, group, label = host.labels.actions) {
                    if (host.store.canUndo && group.compact) {
                        IconButton(onClick = host.store::undo,
                            modifier = Modifier.semantics { contentDescription = host.labels.undo }) {
                            Text("↶", color = host.theme.foreground, fontSize = 21.sp)
                        }
                    }
                    Actions(host, group)
                }
                if (h.grip == Grip.Right) HandleGrip(host,group,h)
            }
        }
    }
}

@Composable
private fun HandleGrip(host: Host, group: PanelGroup, h: PanelHeader) {
    val id = group.active
    val policy = host.store.panel(id).policy
    if (!policy.move || !policy.drag || !h.drag.handleEnabled) return
    Box(Modifier.size(48.dp).panelMotion(host, id, Handle.Title).testTag("grip-$id")
        .semantics { contentDescription = host.labels.drag }, contentAlignment = Alignment.Center) {
        host.appearance.Part(PanelPart.DragHandle,group,label = host.labels.drag) {
            Text("⠿", color = host.theme.muted)
        }
    }
}

@Composable
private fun PanelTab(host: Host, group: PanelGroup, id: String) {
    val panel = host.store.panel(id)
    val h = host.appearance.resolve(group,panel.source).header
    val active = id == group.active
    val color = if (active) h.color ?: host.theme.accent else h.inactive ?: host.theme.muted
    val fill = h.selection ?: host.theme.accent.copy(alpha = 0.12f)
    val shape = RoundedCornerShape(if (h.tabStyle == TabStyle.Pill) 28.dp else 6.dp)
    val highlighted = active && (h.tabStyle == TabStyle.Pill || h.tabStyle == TabStyle.Boxed)
    Box(contentAlignment = Alignment.BottomCenter) {
        TextButton(
            onClick = { if (!group.compact || host.panes.size > 1) host.store.select(id) },
            shape = shape,
            border = if (active && h.tabStyle == TabStyle.Boxed) BorderStroke(1.dp, color) else null,
            colors = ButtonDefaults.textButtonColors(containerColor = if (highlighted) fill else Color.Transparent),
            contentPadding = PaddingValues(horizontal = h.tabPadding.bounded(12f,60f)),
            modifier = Modifier.heightIn(min = 48.dp).panelFocus(host, id)
                .panelMotion(host, id, Handle.Tab, h.drag.tabsEnabled)
                .testTag("tab-$id").semantics {
                    if (host.appearance.component != null) contentDescription = panel.title
                    selected = active
                    role = Role.Tab
                }
        ) {
            host.appearance.Part(PanelPart.Tab, group, id, panel.title) {
                panel.icon?.let { it(color); Spacer(Modifier.width(6.dp)) }
                Text(panel.title, color = color, style = LocalTextStyle.current.merge(h.textStyle))
            }
        }
        if (active && h.tabStyle == TabStyle.Underline) Box(Modifier.size(40.dp,2.dp).background(color))
    }
}
