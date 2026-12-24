package com.dexagonal.panels

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.text.BreakIterator

internal fun collapsedInitial(title: String): String {
    val text = title.trimStart()
    if (text.isEmpty()) return "?"
    val characters = BreakIterator.getCharacterInstance()
    characters.setText(text)
    return text.substring(0, characters.next())
}

internal fun Host.toggleTarget(id: String) = dock?.groups?.firstOrNull {
    (it.collapsible || it.collapsed != null) && id in it.tabs
}

internal fun Host.toggleGroup(id: String, select: Boolean = false): Boolean {
    val group = toggleTarget(id) ?: return false
    val changed = if (group.collapsed == null) store.collapse(id) else store.expand(id, select)
    if (changed) focusTab(store.focus)
    return changed
}

@Composable
internal fun PanelRail(host: Host, group: PanelGroup, side: Boolean) {
    val scroll = rememberScrollState()
    val tabs = @Composable {
        for (id in group.tabs) key(id) { RailTab(host, group, id, side) }
    }
    val expand = @Composable {
        Box(Modifier.size(44.dp).testTag("expand-${group.active}")
            .clickable(role = Role.Button) { host.toggleGroup(group.active) }
            .clearAndSetSemantics {
                contentDescription = host.labels.expandGroup
                role = Role.Button
                onClick { host.toggleGroup(group.active) }
            }, contentAlignment = Alignment.Center) {
            Text(if (side) "↔" else "↕", color = host.theme.accent)
        }
    }
    if (side) {
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f).selectableGroup().verticalScroll(scroll)) { tabs() }
            expand()
        }
    } else {
        Row(Modifier.fillMaxSize()) {
            Row(Modifier.weight(1f).selectableGroup().horizontalScroll(scroll)) { tabs() }
            expand()
        }
    }
}

@Composable
private fun RailTab(host: Host, group: PanelGroup, id: String, side: Boolean) {
    val panel = host.store.panel(id)
    val active = id == group.active
    val style = host.appearance.resolve(group, panel.source)
    val h = style.header
    val rule = style.collapse
    val color = if (active) h.color ?: host.theme.accent else h.inactive ?: host.theme.muted
    val fill = h.selection ?: host.theme.accent.copy(alpha = 0.14f)
    val icons = rule.tabs == CollapsedTabs.Icons
    val frame = if (icons) Modifier.size(44.dp)
                else if (side) Modifier.fillMaxWidth().height(126.dp)
                else Modifier.fillMaxHeight().widthIn(min = 44.dp, max = 180.dp)
    val reveal = if (active) {
        val requester = remember { BringIntoViewRequester() }
        LaunchedEffect(side, group.tabs, rule.tabs) {
            withFrameNanos { }
            requester.bringIntoView()
        }
        Modifier.bringIntoViewRequester(requester)
    } else Modifier
    Box(frame.then(reveal).background(if (active) fill else Color.Transparent)
        .testTag("rail-$id").panelFocus(host, id)
        .previewInput(host, id, rule)
        .selectable(active, enabled = rule.click != StripAction.None, role = Role.Tab) {
            host.preview.activate(host, id, rule.click)
        }
        .semantics { contentDescription = panel.title }, contentAlignment = Alignment.Center) {
        val label = if (side && !icons) Modifier.requiredSize(126.dp, 44.dp).rotate(90f) else Modifier
        Row(label.padding(horizontal = if (icons) 0.dp else 10.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center) {
            host.appearance.Part(PanelPart.Tab, group, id, panel.title) {
                if (rule.tabs != CollapsedTabs.Labels) panel.icon?.let {
                    it(color)
                    if (!icons) Spacer(Modifier.width(6.dp))
                }
                if (!icons || panel.icon == null) {
                    val labelText = if (icons) remember(panel.title) { collapsedInitial(panel.title) } else panel.title
                    Text(labelText, color = color, style = h.textStyle,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}
