package com.dexagonal.panels

import androidx.compose.foundation.layout.*
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Hover previews never change the dock's active tab, focus or layout history. */
internal class StripPreview(private val scope: CoroutineScope) {
    var id by mutableStateOf<String?>(null)
        private set
    private var sticky = false
    private var timer: Job? = null

    fun dismiss() {
        timer?.cancel()
        sticky = false
        id = null
    }

    fun activate(host: Host, tab: String, action: StripAction, hover: Boolean = false) {
        timer?.cancel()
        when (action) {
            StripAction.Expand -> host.toggleGroup(tab, select = true)
            StripAction.Overlay -> {
                if (sticky && id == tab) dismiss()
                else {
                    sticky = !hover
                    id = tab
                }
            }
            StripAction.None -> Unit
        }
    }

    fun enter(host: Host, tab: String?, rule: PanelCollapse?) {
        if (sticky) return
        timer?.cancel()
        if (rule == null || tab == null || rule.hover == StripAction.None) return
        timer = scope.launch {
            delay(rule.hoverDelay.coerceIn(0, 5000).toLong())
            activate(host, tab, rule.hover, hover = true)
        }
    }

    fun keep() {
        timer?.cancel()
        sticky = true
    }

    fun leave() {
        timer?.cancel()
        if (id != null && !sticky) timer = scope.launch {
            delay(180)
            dismiss()
        }
    }
}

internal fun Modifier.previewInput(host: Host, tab: String? = null, rule: PanelCollapse? = null) =
    pointerInput(host.preview, tab, rule) {
        awaitPointerEventScope {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                if (tab == null && event.type == PointerEventType.Press) host.preview.keep()
                if (event.changes.none { it.type == PointerType.Mouse || it.type == PointerType.Stylus }) continue
                when (event.type) {
                    PointerEventType.Enter -> host.preview.enter(host, tab, rule)
                    PointerEventType.Exit -> host.preview.leave()
                }
            }
        }
    }

@Composable
internal fun PreviewHeader(host: Host, id: String) {
    Row(Modifier.fillMaxWidth().padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(host.store.panel(id).title, modifier = Modifier.weight(1f), color = host.theme.foreground, maxLines = 1)
        IconButton(onClick = { host.toggleGroup(id, select = true) }, modifier = Modifier.testTag("pin-$id")
            .semantics { contentDescription = host.labels.pinOpen }) {
            Text("⤢", color = host.theme.accent)
        }
        IconButton(onClick = host.preview::dismiss, modifier = Modifier.testTag("close-preview")
            .semantics { contentDescription = host.labels.closePreview }) {
            Text("×", color = host.theme.foreground)
        }
    }
}
