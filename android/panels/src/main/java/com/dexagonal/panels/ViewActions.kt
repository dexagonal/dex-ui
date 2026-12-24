package com.dexagonal.panels

import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

internal fun Host.editView(action: PanelAction, id: String): Boolean {
    return when (action) {
        PanelAction.SplitRight, PanelAction.SplitBelow -> {
            val axis = if (action == PanelAction.SplitRight) PanelAxis.X else PanelAxis.Y
            if (store.split(id, axis) == null) return false
            show(false)
            true
        }
        PanelAction.Clone -> store.clone(id) != null
        PanelAction.CloseCopy -> store.closeCopy(id)
        else -> false
    }
}

internal fun PanelStore.viewActions(id: String): List<PanelAction> {
    val panel = panel(id)
    val docked = floating(id) == null
    return buildList {
        if (docked && panel.policy.split) {
            add(PanelAction.SplitRight)
            add(PanelAction.SplitBelow)
        }
        if (docked && panel.policy.clone) add(PanelAction.Clone)
        if (panel.source != id) add(PanelAction.CloseCopy)
    }
}

@Composable
internal fun ViewActions(host: Host, id: String, close: () -> Unit) {
    val store = host.store
    host.toggleTarget(id)?.let { group ->
        val label = if (group.collapsed == null) host.labels.collapseGroup else host.labels.expandGroup
        DropdownMenuItem(
            text = { Text(label) },
            trailingIcon = { store.bindings.values[PanelAction.ToggleGroup]?.let { Text(it.title(host.labels)) } },
            onClick = { close(); host.toggleGroup(id) }
        )
    }
    for (action in store.viewActions(id)) {
        DropdownMenuItem(
            text = { Text(action.label(host.labels)) },
            trailingIcon = { store.bindings.values[action]?.let { Text(it.title(host.labels)) } },
            onClick = { close(); host.editView(action, id) }
        )
    }
}
