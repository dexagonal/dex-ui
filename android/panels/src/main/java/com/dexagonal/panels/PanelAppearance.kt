package com.dexagonal.panels

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

internal fun Float?.bounded(fallback: Float, max: Float) = this?.takeIf(Float::isFinite)?.coerceIn(0f, max) ?: fallback
internal fun Dp?.bounded(fallback: Float, max: Float) = this?.value.bounded(fallback, max).dp

enum class MaterialKind { Solid, Translucent, Glass, Acrylic, Custom }
data class PanelMaterial(
    val kind: MaterialKind = MaterialKind.Solid,
    val tint: Color? = null,
    val opacity: Float? = null,
    val blur: Dp? = null,
    val saturation: Float? = null,
    val highlight: Float? = null
) {
    internal val frosted get() = kind == MaterialKind.Glass || kind == MaterialKind.Acrylic
    internal val alpha get() = when (kind) {
        MaterialKind.Solid -> 1f
        MaterialKind.Translucent -> opacity.bounded(0.72f, 1f)
        MaterialKind.Glass -> opacity.bounded(0.6f, 1f)
        MaterialKind.Acrylic -> opacity.bounded(0.78f, 1f)
        MaterialKind.Custom -> opacity.bounded(1f, 1f)
    }
    internal val radius get() = if (!frosted) 0.dp else blur.bounded(if (kind == MaterialKind.Glass) 14f else 28f, 64f)
}

enum class HeaderPosition { Top, Bottom, Hidden }
enum class TabStyle { Plain, Underline, Pill, Boxed }
enum class Grip { Left, Right, Hidden }
enum class DragSource {
    All, Handle, Title, Tabs;
    internal val tabsEnabled get() = this == All || this == Tabs
    internal val titleEnabled get() = this == All || this == Title
    internal val handleEnabled get() = this == All || this == Handle
}

/** The rule between a panel header and its content. A null color uses the theme. */
data class HeaderSeparator(
    val visible: Boolean = true,
    val color: Color? = null,
    val thickness: Dp = 1.dp
) {
    internal val extent get() = if (visible) thickness.bounded(1f, 16f) else 0.dp
}

data class PanelHeader(
    val position: HeaderPosition = HeaderPosition.Top,
    val height: Dp = 48.dp,
    val padding: Dp = 0.dp,
    val background: Color? = null,
    val color: Color? = null,
    val textStyle: TextStyle = TextStyle(fontWeight = FontWeight.SemiBold),
    val tabStyle: TabStyle = TabStyle.Plain,
    val tabPadding: Dp = 12.dp,
    val tabGap: Dp = 0.dp,
    val selection: Color? = null,
    val inactive: Color? = null,
    val grip: Grip = Grip.Hidden,
    val drag: DragSource = DragSource.All,
    val separator: HeaderSeparator = HeaderSeparator()
) {
    internal val extent get() = if (position == HeaderPosition.Hidden) 0.dp else height.bounded(48f, 144f).coerceAtLeast(48.dp)
    internal fun contains(y: Float, h: Float) = when (position) {
        HeaderPosition.Hidden -> false
        HeaderPosition.Top -> y < extent.value
        HeaderPosition.Bottom -> y >= h - extent.value
    }
}

data class PanelBorder(
    val color: Color? = null, val width: Dp = 0.dp,
    val glow: Dp = 0.dp, val glowColor: Color? = null, val innerGlow: Dp = 0.dp,
    val focusGlow: Dp? = null, val hoverGlow: Dp? = null, val dragGlow: Dp? = null,
    val shadow: Color = Color.Black.copy(alpha = 0.2f), val shadowRadius: Dp = 0.dp,
    val durationMillis: Int = 140
)
enum class CollapsedTabs { Both, Icons, Labels }
enum class StripAction { Expand, Overlay, None }
data class PanelCollapse(
    val tabs: CollapsedTabs = CollapsedTabs.Both,
    val click: StripAction = StripAction.Expand,
    val hover: StripAction = StripAction.None,
    val hoverDelay: Int = 300
)
data class PanelStyle(
    val material: PanelMaterial = PanelMaterial(),
    val header: PanelHeader = PanelHeader(),
    val shape: PanelShape = PanelShape(),
    val border: PanelBorder = PanelBorder(),
    val collapse: PanelCollapse = PanelCollapse()
)

data class PanelGroup(
    val tabs: List<String>, val active: String, val compact: Boolean = false, val floating: Boolean = false,
    val collapsed: PanelAxis? = null
)
enum class PanelPart { Header, Tab, DragHandle, Actions, Menu, Divider, DropIndicator, Surface }
data class PanelPartContext(val part: PanelPart, val group: PanelGroup, val id: String, val label: String) {
    val selected get() = group.active == id
}

typealias PanelComponent = @Composable (PanelPartContext, @Composable () -> Unit) -> Unit
typealias StyleRule = (PanelStyle) -> PanelStyle

data class PanelAppearance(
    val defaults: PanelStyle = PanelStyle(),
    val workspace: StyleRule? = null,
    val group: ((PanelGroup, PanelStyle) -> PanelStyle)? = null,
    val panels: Map<String, StyleRule> = emptyMap(),
    val component: PanelComponent? = null,
    val background: PanelBackground? = null,
    val dividerColor: Color? = null,
    val dividerThickness: Dp = 4.dp,
    val dropColor: Color? = null,
    val dropOpacity: Float = 0.14f,
    val dropRadius: Dp? = null,
    val reducedMotion: Boolean = false,
    val reducedTransparency: Boolean = false,
    val lowPower: Boolean = false,
    /** Sample the shared background inside the panel outlines only. */
    val clipBackgroundToPanels: Boolean = false
) {
    fun resolve(context: PanelGroup, id: String = context.active): PanelStyle {
        val base = workspace?.invoke(defaults) ?: defaults
        val stack = group?.invoke(context, base) ?: base
        val style = panels[id]?.invoke(stack) ?: stack
        return if (reducedTransparency) style.copy(material = PanelMaterial(tint = style.material.tint)) else style
    }

    @Composable
    internal fun Part(part: PanelPart, group: PanelGroup, id: String = group.active, label: String = "",
                      children: @Composable () -> Unit) {
        if (component == null) children() else component.invoke(PanelPartContext(part, group, id, label), children)
    }
}
