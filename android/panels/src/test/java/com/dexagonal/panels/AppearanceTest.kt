package com.dexagonal.panels

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.dp
import org.junit.Assert.*
import org.junit.Test

class AppearanceTest {
    @Test fun iconFallbackKeepsTheFirstCharacterIntact() {
        assertEquals("📁", collapsedInitial("📁 Files"))
        assertEquals("E\u0301", collapsedInitial(" E\u0301diteur"))
        assertEquals("?", collapsedInitial(" "))
    }

    @Test fun cascadeRespectsExplicitZeroAndRestoresAReadableFallback() {
        val group = PanelGroup(listOf("a","b"),"a")
        val design = PanelAppearance(
            defaults = PanelStyle(material = PanelMaterial(MaterialKind.Glass, opacity = 0.6f)),
            workspace = { it.copy(material = it.material.copy(blur = 20.dp)) },
            group = { g, s -> if (g.tabs.size > 1) s.copy(header = s.header.copy(position = HeaderPosition.Bottom)) else s },
            panels = mapOf("a" to { it.copy(material = it.material.copy(blur = 0.dp),
                header = it.header.copy(height = Float.NaN.dp, drag = DragSource.Handle)) })
        )
        val style = design.resolve(group)
        assertEquals(0.6f, style.material.alpha)
        assertEquals(0.dp, style.material.radius)
        assertEquals(20.dp, design.resolve(group,"b").material.radius)
        assertEquals(48.dp,style.header.extent)
        assertTrue(style.header.contains(102f,140f))
        assertFalse(style.header.contains(2f,140f))
        assertFalse(style.header.drag.titleEnabled)
        assertFalse(style.header.drag.tabsEnabled)
        assertTrue(style.header.drag.handleEnabled)
        val reduced = design.copy(reducedTransparency = true).resolve(group,"b")
        assertEquals(1f, reduced.material.alpha)
        assertEquals(0.dp, reduced.material.radius)
    }

    @Test fun shapeTestsMatchVisibleCorners() {
        val shape = PanelShape(ShapeKind.Chamfer,corners = listOf(24.dp,0.dp,0.dp,0.dp))
        assertFalse(shape.contains(2f,1f,100f,100f))
        assertTrue(shape.contains(98f,1f,100f,100f))
        val polygon = PanelShape(ShapeKind.Polygon,points = listOf(Offset.Zero, Offset(1f,0f), Offset(0f,1f)))
        assertTrue(polygon.contains(2f,2f,100f,100f))
        assertFalse(polygon.contains(90f,90f,100f,100f))
        assertTrue(polygon.copy(points = emptyList()).contains(90f,90f,100f,100f))
    }
}
