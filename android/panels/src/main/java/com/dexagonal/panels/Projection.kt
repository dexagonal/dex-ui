package com.dexagonal.panels

import org.json.JSONArray
import org.json.JSONObject

internal fun JSONArray.strings() = List(length()) { getString(it) }
private fun <T> JSONArray.mapItems(make: (JSONObject) -> T) = List(length()) { make(getJSONObject(it)) }
private fun JSONObject.number(key: String) = getDouble(key).toFloat()

data class PanelFrame(val x: Double, val y: Double, val width: Double, val height: Double) {
    internal fun json() = JSONObject().put("x", x).put("y", y).put("w", width).put("h", height)
    internal constructor(obj: JSONObject): this(obj.getDouble("x"), obj.getDouble("y"),
        obj.getDouble("w"), obj.getDouble("h"))
}

internal class Frame(data: JSONObject) {
    val x = data.number("x")
    val y = data.number("y")
    val width = data.number("w")
    val height = data.number("h")
}

internal class Group(data: JSONObject) {
    val frame = Frame(data.getJSONObject("rect"))
    val tabs = data.getJSONArray("tabs").strings()
    val active = data.getString("active")
    val floating = data.getBoolean("floating")
    val collapsed = when (data.optString("collapsed")) {
        "x" -> PanelAxis.X
        "y" -> PanelAxis.Y
        else -> null
    }
    val overlay = data.optJSONObject("overlay")?.let(::Frame)
    val collapsible = data.optBoolean("collapsible")
}

internal class Splitter(data: JSONObject) {
    val frame = Frame(data.getJSONObject("rect"))
    val path = data.getString("path")
    val horizontal = data.getString("axis") == "x"
    val enabled = data.getBoolean("enabled")
    val toggle = data.optString("toggle", "").ifEmpty { null }
    val low = data.number("low")
    val high = data.number("high")
    val span = data.number("span")
    val offset = data.number("offset")
    private val link = data.optString("link", "")
    private val position get() = if (horizontal) frame.x else frame.y

    fun guides(peers: List<Splitter>) = peers.mapNotNull { peer ->
        if (peer.horizontal != horizontal || path.startsWith(peer.path) || peer.path.startsWith(path) ||
            (link.isNotEmpty() && peer.link == link)) null
        else peer.position - position + offset
    }
}

internal class Projection(data: JSONObject) {
    val compact = data.getBoolean("compact")
    val groups = data.getJSONArray("groups").mapItems(::Group)
    val dividers = data.getJSONArray("dividers").mapItems(::Splitter)
    val paneOrder = groups.filterNot { it.floating }.map { it.active } +
        groups.filter { it.floating }.map { it.active }.sorted()
}
