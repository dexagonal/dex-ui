package com.dexagonal.panels

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.*

enum class ShapeKind { Theme, Square, Round, Continuous, Chamfer, Polygon }

/** Corners start at the upper left and go clockwise. Polygon vertices use unit coordinates. */
data class PanelShape(
    val kind: ShapeKind = ShapeKind.Theme,
    val size: Dp = 12.dp,
    val corners: List<Dp> = emptyList(),
    val points: List<Offset> = emptyList()
) {
    internal fun native(radius: Dp): Shape = when (kind) {
        ShapeKind.Theme -> RoundedCornerShape(radius)
        ShapeKind.Square -> RectangleShape
        else -> object : Shape {
            override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
                val path = Path().apply {
                    fillType = PathFillType.EvenOdd
                    vertices(size.width, size.height, density.density).forEachIndexed { index, p ->
                        if (index == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
                    }
                    close()
                }
                return Outline.Generic(path)
            }
        }
    }

    private fun vertices(w: Float, h: Float, density: Float): List<Offset> {
        if (kind == ShapeKind.Polygon) {
            if (points.size in 3..256 && points.all { it.x in 0f..1f && it.y in 0f..1f })
                return points.map { Offset(it.x * w, it.y * h) }
            return listOf(Offset.Zero, Offset(w, 0f), Offset(w, h), Offset(0f, h))
        }
        val count = if (kind == ShapeKind.Chamfer) 1 else 10
        val limit = min(w, h) / 2f
        return buildList {
            repeat(4) { i ->
                val r = min(limit, (corners.getOrNull(i) ?: this@PanelShape.size).value.bounded(12f, Float.MAX_VALUE) * density)
                val x = if (i == 0 || i == 3) r else w - r
                val y = if (i < 2) r else h - r
                if (r == 0f) add(Offset(x,y)) else for (j in 0..count) {
                    val angle = PI / 2.0 * (2 + i + j.toDouble() / count)
                    add(Offset(x + r * curve(cos(angle)), y + r * curve(sin(angle))))
                }
            }
        }
    }
    private fun curve(v: Double): Float = if (kind == ShapeKind.Continuous) (sign(v) * sqrt(abs(v))).toFloat() else v.toFloat()

    fun contains(x: Float, y: Float, width: Float, height: Float): Boolean {
        if (width <= 0f || height <= 0f || x !in 0f..width || y !in 0f..height) return false
        if (kind == ShapeKind.Square || kind == ShapeKind.Theme) return true
        val path = vertices(width, height, 1f)
        var a = path.last()
        var hit = false
        for (b in path) {
            if ((b.y > y) != (a.y > y) && x < (a.x - b.x) * (y - b.y) / (a.y - b.y) + b.x) hit = !hit
            a = b
        }
        return hit
    }
}
