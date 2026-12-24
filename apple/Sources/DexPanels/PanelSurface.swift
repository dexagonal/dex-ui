import SwiftUI

struct PanelSurface: ViewModifier {
    let group: PanelGroup
    let appearance: PanelAppearance
    let style: PanelStyle
    let theme: PanelTheme
    let focused: Bool
    let dragging: Bool
    let motion: Bool
    var contributesOutline = true
    @State private var hovered = false
    private var outline: PanelShape { style.shape.resolved(theme.radius) }
    private var edge: PanelBorder { style.border }
    private var lamp: Color { edge.glowColor ?? theme.accent }
    private var glow: CGFloat {
        let active =
            dragging ? edge.dragGlow : hovered ? edge.hoverGlow : focused ? edge.focusGlow : nil
        return bounded(active ?? edge.glow, 0, 96)
    }

    @ViewBuilder private var material: some View {
        let m = style.material
        let saturation = bounded(m.saturation, 1.3, 4)
        let sheen = bounded(m.highlight, m.frosted ? 0.16 : 0, 1)
        if m.radius > 0 {
            Rectangle().fill(m.kind == .glass ? Material.ultraThin : Material.thin)
                .saturation(saturation).blur(radius: m.radius / 2, opaque: false)
        }
        (m.tint ?? theme.surface).opacity(m.alpha)
        if sheen > 0 {
            LinearGradient(
                colors: [Color.white.opacity(sheen), .clear], startPoint: .topLeading, endPoint: .center)
        }
        if appearance.component != nil {
            appearance.part(.surface, group: group) { Color.clear }
        }
    }

    @ViewBuilder private var border: some View {
        if edge.innerGlow > 0 {
            outline.stroke(lamp.opacity(0.55), lineWidth: bounded(edge.innerGlow, 0, 96) / 2)
                .blur(radius: bounded(edge.innerGlow, 0, 96) / 2)
        }
        if edge.width > 0 {
            outline.stroke(edge.color ?? theme.muted, lineWidth: 2 * bounded(edge.width, 0, 16))
        }
    }

    func body(content: Content) -> some View {
        content
            .padding(bounded(edge.width, 0, 16))
            .background { ZStack { material }.allowsHitTesting(false).accessibilityHidden(true) }
            .overlay { ZStack { border }.allowsHitTesting(false) }
            .clipShape(outline, style: FillStyle(eoFill: true))
            .contentShape(outline, eoFill: true)
            .anchorPreference(key: PanelOutlines.self, value: .bounds) { frame in
                appearance.clipBackgroundToPanels && contributesOutline && !group.floating
                    ? [.init(frame: frame, shape: outline)] : []
            }
            .background {
                if glow > 0 {
                    outline.stroke(lamp.opacity(0.8), lineWidth: 2).blur(radius: glow / 3)
                        .allowsHitTesting(false)
                }
            }
            .shadow(color: edge.shadow, radius: bounded(edge.shadowRadius, 0, 96))
            .onHover { hovered = $0 }
            .animation(motion ? .easeOut(duration: bounded(edge.duration, 0.14, 1.2)) : nil, value: glow)
    }
}
