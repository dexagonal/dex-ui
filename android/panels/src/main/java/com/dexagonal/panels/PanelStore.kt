package com.dexagonal.panels

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject

/** All calls belong on the UI thread. The host retains resource data by panel ID. */
class PanelStore(
    val panels: List<Panel>,
    layout: String,
    private val onCommit: (String) -> Unit = {}
) {
    private val catalog = JSONObject().also { obj ->
        for (panel in panels) obj.put(panel.id, panel.policy.json())
        require(obj.length() == panels.size)
    }
    private var document: JSONObject
    private val history = ArrayDeque<Pair<JSONObject, List<String>>>()
    var order: List<String> by mutableStateOf(panels.map { it.id })
        private set
    var revision by mutableIntStateOf(0)
        private set
    var focus by mutableStateOf("")
        private set
    var lastError by mutableStateOf<String?>(null)
        private set
    val canUndo get() = history.isNotEmpty()

    init {
        val input = JSONObject(layout)
        val data = input.optJSONObject("layout") ?: input
        document = call(data).getJSONObject("layout")
        val windows = document.getJSONArray("windows")
        for (i in 1 until windows.length()) {
            val command = command("recover").put("window", windows.getJSONObject(i).getString("id"))
            document = call(document, command).getJSONObject("layout")
        }
        val saved = input.optJSONArray("order")?.strings()
        if (saved != null && saved.sorted() == order.sorted()) order = saved
        focus = document.getString("focus")
    }

    private fun command(name: String) = JSONObject().put("type", name)
    private fun call(layout: JSONObject, cmd: JSONObject? = null, viewport: JSONObject? = null): JSONObject {
        val request = JSONObject().put("layout", layout).put("catalog", catalog)
            .put("command", cmd).put("viewport", viewport)
        val result = JSONObject(PanelsBridge.call(request.toString()))
        if (result.has("error")) throw PanelException(result.getString("error"))
        return result
    }

    fun snapshot(): String = JSONObject().put("layout", document).put("order", JSONArray(order)).toString()
    fun layout() = document.toString()
    fun panel(id: String): Panel = panels.first { it.id == id }
    fun select(id: String) = send(command("focus").put("id", id), false)

    fun move(id: String, target: String, edge: Edge, drag: Boolean = false) =
        send(command("place").put("window", "main").put("id", id)
            .put("target", target).put("zone", edge.name.lowercase()).put("drag", drag))

    fun resize(path: String, ratio: Double) =
        send(command("resize").put("window", "main").put("path", path).put("ratio", ratio))

    fun reorder(id: String, index: Int, drag: Boolean = false) {
        val old = order.indexOf(id)
        if (index !in order.indices || old < 0 || index == old) return
        val policy = panel(id).policy
        if (!policy.move || (drag && !policy.drag)) {
            lastError = if (!policy.move) "locked" else "dragDisabled"
            return
        }
        remember()
        order = order.toMutableList().apply { removeAt(old); add(index, id) }
        commit()
    }

    fun undo() {
        val (doc, old) = history.removeLastOrNull() ?: return
        document = doc
        order = old
        commit()
    }

    internal fun project(width: Float, height: Float, gap: Float): Projection {
        val viewport = JSONObject().put("width", width.toDouble())
            .put("height", height.toDouble()).put("gap", gap.toDouble())
        return Projection(call(document, viewport = viewport).getJSONObject("projection"))
    }

    private fun send(cmd: JSONObject, edit: Boolean = true): Boolean {
        val next = try { call(document, cmd).getJSONObject("layout") }
        catch (e: PanelException) { lastError = e.code; return false }
        if (edit) remember()
        document = next
        commit()
        return true
    }

    private fun remember() {
        history.addLast(document to order)
        if (history.size > 32) history.removeFirst()
    }

    private fun commit() {
        focus = document.getString("focus")
        lastError = null
        revision++
        onCommit(snapshot())
    }
}
