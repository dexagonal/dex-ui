package com.dexagonal.showcase

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.dexagonal.panels.*

internal enum class LabStyle(val label: String) {
    Standard(Copy.standard), Aurora(Copy.aurora), Paper(Copy.paper);

    val next get() = entries[(ordinal + 1) % entries.size]

    fun appearance(): PanelAppearance = when (this) {
        Standard -> PanelAppearance()
        Paper -> PanelAppearance(defaults = PanelStyle(
            collapse = PanelCollapse(tabs = CollapsedTabs.Labels, hover = StripAction.Overlay),
            header = PanelHeader(tabStyle = TabStyle.Boxed, tabPadding = 8.dp,
                textStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 12.sp, fontWeight = FontWeight.Bold)),
            shape = PanelShape(ShapeKind.Square),
            border = PanelBorder(width = 2.dp)
        ))
        Aurora -> PanelAppearance(
            background = PanelBackground.Aurora,
            clipBackgroundToPanels = true,
            defaults = PanelStyle(
                collapse = PanelCollapse(tabs = CollapsedTabs.Icons,
                    click = StripAction.Overlay, hover = StripAction.Overlay),
                material = PanelMaterial(MaterialKind.Glass, opacity = 0.68f, blur = 12.dp, saturation = 1.35f),
                shape = PanelShape(ShapeKind.Continuous, size = 18.dp),
                border = PanelBorder(width = 1.dp, color = Color(0x88B8B9FC), glowColor = Color(0xFF9995FF),
                    innerGlow = 10.dp, glow = 4.dp, focusGlow = 16.dp, hoverGlow = 12.dp, dragGlow = 20.dp),
                header = PanelHeader(tabStyle = TabStyle.Pill, tabGap = 4.dp, tabPadding = 8.dp, grip = Grip.Left,
                    separator = HeaderSeparator(visible = false))
            ),
            group = { group, s ->
                if (group.tabs.size > 1) s.copy(header = s.header.copy(position = HeaderPosition.Bottom)) else s
            },
            panels = mapOf(
                "scope" to { s -> s.copy(
                    shape = PanelShape(ShapeKind.Chamfer, corners = listOf(0.dp,20.dp,0.dp,20.dp)),
                    border = s.border.copy(width = 2.dp)) },
                "library" to { s -> s.copy(shape = PanelShape(ShapeKind.Round, corners = listOf(24.dp,8.dp,8.dp,24.dp))) },
                "controls" to { s -> s.copy(header = s.header.copy(grip = Grip.Right),
                    material = s.material.copy(kind = MaterialKind.Acrylic, opacity = 0.8f)) }
            ),
            dividerColor = Color(0xFFACA9FF),
            dropRadius = 16.dp,
            component = { context, content ->
                when {
                    context.part == PanelPart.DragHandle -> Text("╱╱", color = MaterialTheme.colorScheme.primary)
                    context.part == PanelPart.Tab && context.selected && !context.group.compact -> {
                        val dot = Modifier.size(6.dp).background(MaterialTheme.colorScheme.primary, CircleShape)
                        if (context.group.collapsed != null) {
                            Box(Modifier.size(34.dp), contentAlignment = Alignment.Center) {
                                content()
                                Box(Modifier.align(Alignment.TopEnd).then(dot))
                            }
                        } else Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(dot)
                            Spacer(Modifier.width(5.dp))
                            content()
                        }
                    }
                    else -> content()
                }
            }
        )
    }
}
