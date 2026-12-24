package com.dexagonal.panels

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject

/** All calls belong on the UI thread. The host retains resource data by panel ID. */
class PanelStore(
    panels: List<Panel>,
    layout: String,
    private val onCommit: (String) -> Unit = {}
) {
    var panels by mutableStateOf(panels.toList())
        private set
    var bindings by mutableStateOf(PanelBindings())
        private set
    var onPreferences: ((PanelBindings, Map<String, PanelPolicy>) -> Unit)? = null
    val registered get() = panels.filter { it.id == it.source }
    val policies get() = registered.associate { it.id to it.policy }
    private var catalog = JSONObject(PanelPolicy.encode(policies)).also { require(it.length() == panels.size) }
    private var document: JSONObject
    private val history = ArrayDeque<Pair<JSONObject, List<String>>>()
    private val future = ArrayDeque<Pair<JSONObject, List<String>>>()
    var order: List<String> by mutableStateOf(panels.map { it.id })
        private set
    var revision by mutableIntStateOf(0)
        private set
    var focus by mutableStateOf("")
        private set
    var lastError by mutableStateOf<String?>(null)
        private set
    var canUndo by mutableStateOf(false)
        private set
    var canRedo by mutableStateOf(false)
        private set

    init {
        val input = JSONObject(layout)
        val data = input.optJSONObject("layout") ?: input
        document = call(data, importing = true).getJSONObject("layout")
        val windows = document.getJSONArray("windows")
        for (i in 1 until windows.length()) {
            val command = command("recover").put("window", windows.getJSONObject(i).getString("id"))
            document = call(document, command).getJSONObject("layout")
        }
        this.panels = views(panels, document)
        order = this.panels.map { it.id }
        val saved = input.optJSONArray("order")?.strings()
        if (saved != null && saved.sorted() == order.sorted()) order = saved
        focus = document.getString("focus")
    }

    private fun command(name: String) = JSONObject().put("type", name)
    private fun call(layout: JSONObject, cmd: JSONObject? = null, viewport: JSONObject? = null,
                     rules: JSONObject = catalog, importing: Boolean = false): JSONObject {
        val request = JSONObject().put("layout", layout).put("catalog", rules)
            .put("command", cmd).put("viewport", viewport).put("importing", importing)
        val result = JSONObject(PanelsBridge.call(request.toString()))
        if (result.has("error")) throw PanelException(result.getString("error"))
        return result
    }

    fun snapshot(): String = JSONObject().put("layout", document).put("order", JSONArray(order)).toString()
    fun layout() = document.toString()
    fun panel(id: String): Panel = panels.first { it.id == id }
    fun source(id: String): String = panel(id).source
    fun select(id: String) = send(command("focus").put("id", id), false)

    fun split(id: String, axis: PanelAxis): String? =
        if (send(command("split").put("id", id).put("axis", axis.name.lowercase()))) focus else null

    fun clone(id: String): String? = if (send(command("clone").put("id", id))) focus else null

    fun closeCopy(id: String) = send(command("closeCopy").put("id", id))

    fun collapse(id: String) = send(command("collapse").put("id", id))

    fun expand(id: String, select: Boolean = false) =
        send(command("expand").put("id", id).put("select", select))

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

    fun undo() = travel(history, future)
    fun redo() = travel(future, history)

    private fun travel(from: ArrayDeque<Pair<JSONObject, List<String>>>, to: ArrayDeque<Pair<JSONObject, List<String>>>) {
        val (doc, old) = from.removeLastOrNull() ?: return
        to.addLast(document to order)
        document = doc
        order = old
        syncViews()
        commit()
    }

    fun bind(keys: PanelBindings) {
        require(keys.valid)
        bindings = PanelBindings(keys.values.toMap())
        onPreferences?.invoke(bindings, policies)
    }

    /** Only the host grants permissions. Imported layout data never changes them. */
    fun configure(rules: Map<String, PanelPolicy>) {
        require(policies.keys.containsAll(rules.keys))
        val next = JSONObject(PanelPolicy.encode(policies + rules))
        call(document, rules = next)
        panels = views(registered.map { p -> Panel(p.id, p.title, rules[p.id] ?: p.policy, p.icon) }, document)
        catalog = next
        history.clear()
        future.clear()
        canUndo = false
        canRedo = false
        lastError = null
        revision++
        onPreferences?.invoke(bindings, policies)
    }

    fun restore(data: String): Boolean {
        val source = JSONObject(data)
        val layout = source.optJSONObject("layout") ?: source
        val expected = views(registered, layout).map { it.id }
        val ids = source.optJSONArray("order")?.strings() ?: expected
        if (ids.sorted() != expected.sorted() || layout.getJSONArray("windows").length() != 1 ||
            order.indices.any { ids.getOrNull(it) != order[it] && !panel(order[it]).policy.move }) {
            lastError = "invalid"
            return false
        }
        return send(command("restore").put("layout", layout), replacingOrder = ids)
    }

    fun float(id: String, frame: PanelFrame = PanelFrame(0.16, 0.13, 0.56, 0.58)) =
        send(command("float").put("id", id).put("frame", frame.json()))

    fun setFrame(id: String, frame: PanelFrame, drag: Boolean = false) =
        send(command("frame").put("id", id).put("frame", frame.json()).put("drag", drag))

    fun dock(id: String) = send(command("place").put("window", "main").put("id", id).put("zone", "stack"))

    fun floating(id: String): PanelFrame? {
        val floats = document.getJSONArray("windows").getJSONObject(0).getJSONArray("floats")
        for (i in 0 until floats.length()) {
            val item = floats.getJSONObject(i)
            if (item.getString("id") == id) return PanelFrame(item.getJSONObject("frame"))
        }
        return null
    }

    internal fun project(width: Float, height: Float, gap: Float): Projection {
        val viewport = JSONObject().put("width", width.toDouble())
            .put("height", height.toDouble()).put("gap", gap.toDouble())
        return Projection(call(document, viewport = viewport).getJSONObject("projection"))
    }

    private fun send(cmd: JSONObject, edit: Boolean = true, replacingOrder: List<String>? = null): Boolean {
        val next = try { call(document, cmd).getJSONObject("layout") }
        catch (e: PanelException) { lastError = e.code; return false }
        if (edit) remember()
        if (replacingOrder != null) order = replacingOrder
        document = next
        when (cmd.getString("type")) {
            "split", "clone", "closeCopy", "restore" -> syncViews(cmd.optString("id"))
        }
        commit()
        return true
    }

    private fun remember() {
        future.clear()
        history.addLast(document to order)
        if (history.size > 32) history.removeFirst()
    }

    private fun syncViews(origin: String? = null) {
        val next = views(registered, document)
        val ids = next.map { it.id }
        if (panels.map { it.id } == ids) return
        panels = next
        val current = ids.toSet()
        if (order.toSet() == current) return
        val valid = order.filter { it in current }.toMutableList()
        val at = valid.indexOf(origin).let { if (it < 0) valid.size else it + 1 }
        valid.addAll(at, ids - valid.toSet())
        order = valid
    }

    private fun commit() {
        canUndo = history.isNotEmpty()
        canRedo = future.isNotEmpty()
        focus = document.getString("focus")
        lastError = null
        revision++
        onCommit(snapshot())
    }
}

private fun views(base: List<Panel>, document: JSONObject): List<Panel> {
    val copies = document.optJSONObject("copies") ?: return base
    val registered = base.associateBy { it.id }
    return base + copies.keys().asSequence().sorted().mapNotNull { id ->
        val source = copies.optJSONObject(id)?.optString("source")
        registered[source]?.let { Panel(id, it) }
    }
}
