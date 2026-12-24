import SwiftUI

public struct PanelMaterial {
    public enum Kind: Sendable { case solid, translucent, glass, acrylic, custom }
    public var kind: Kind
    public var tint: Color?
    public var opacity: Double?
    public var blur: CGFloat?
    public var saturation: Double?
    public var highlight: Double?
    public init(
        _ kind: Kind = .solid, tint: Color? = nil, opacity: Double? = nil, blur: CGFloat? = nil,
        saturation: Double? = nil, highlight: Double? = nil
    ) {
        self.kind = kind
        self.tint = tint
        self.opacity = opacity
        self.blur = blur
        self.saturation = saturation
        self.highlight = highlight
    }
    var frosted: Bool { kind == .glass || kind == .acrylic }
    var alpha: Double {
        if kind == .solid { return 1 }
        let value: Double =
            switch kind {
            case .glass: 0.6
            case .acrylic: 0.78
            case .translucent: 0.72
            default: 1
            }
        return bounded(opacity, value, 1)
    }
    var radius: CGFloat { frosted ? bounded(blur, kind == .glass ? 14 : 28, 64) : 0 }
}

func bounded<T: BinaryFloatingPoint>(_ value: T?, _ fallback: T, _ maximum: T) -> T {
    guard let value, value.isFinite else { return fallback }
    return max(0, min(maximum, value))
}

/// The rule between a panel header and its content. Thickness is measured in points.
public struct HeaderSeparator {
    public var visible: Bool
    public var color: Color?
    public var thickness: CGFloat

    public init(visible: Bool = true, color: Color? = nil, thickness: CGFloat = 1) {
        self.visible = visible
        self.color = color
        self.thickness = thickness
    }

    var extent: CGFloat { visible ? bounded(thickness, 1, 16) : 0 }
}

public struct PanelHeader {
    public enum Position: Sendable { case top, bottom, hidden }
    public enum TabStyle: Sendable { case plain, underline, pill, boxed }
    public enum Grip: Sendable { case left, right, hidden }
    public enum DragSource: Sendable {
        case all, handle, title, tabs
        var tabsEnabled: Bool { self == .all || self == .tabs }
        var handleEnabled: Bool { self == .all || self == .handle }
        var titleEnabled: Bool { self == .all || self == .title }
    }
    public var position = Position.top
    public var separator = HeaderSeparator()
    public var height: CGFloat = 44
    public var padding: CGFloat = 12
    public var background: Color?
    public var color: Color?
    public var font: Font = .subheadline.weight(.semibold)
    public var tabStyle = TabStyle.plain
    public var tabPadding: CGFloat = 0
    public var tabGap: CGFloat = 8
    public var selection: Color?
    public var inactive: Color?
    public var grip = Grip.hidden
    public var drag = DragSource.all
    public init() {}
    public var extent: CGFloat { position == .hidden ? 0 : max(44, bounded(height, 44, 144)) }
    func contains(y: CGFloat, height: CGFloat) -> Bool {
        switch position {
        case .hidden: false
        case .bottom: y >= height - extent
        case .top: y <= extent
        }
    }
}

public struct PanelBorder {
    public var width: CGFloat = 0
    public var color: Color?
    public var glow: CGFloat = 0
    public var glowColor: Color?
    public var innerGlow: CGFloat = 0
    public var focusGlow: CGFloat?
    public var hoverGlow: CGFloat?
    public var dragGlow: CGFloat?
    public var shadow: Color = .black.opacity(0.2)
    public var shadowRadius: CGFloat = 0
    public var duration: Double = 0.14
    public init() {}
}

public struct PanelCollapse: Equatable, Sendable {
    public enum Tabs: Sendable { case both, icons, labels }
    public enum Action: Sendable { case expand, overlay, none }
    public var tabs: Tabs
    public var click: Action
    public var hover: Action
    /// Delay in milliseconds before a pointer hover takes effect.
    public var hoverDelay: Int

    public init(tabs: Tabs = .both, click: Action = .expand, hover: Action = .none, hoverDelay: Int = 300) {
        self.tabs = tabs
        self.click = click
        self.hover = hover
        self.hoverDelay = hoverDelay
    }
}

public struct PanelStyle {
    public var collapse = PanelCollapse()
    public var material = PanelMaterial()
    public var header = PanelHeader()
    public var shape = PanelShape.theme
    public var border = PanelBorder()
    public init() {}
}

public struct PanelGroup: Sendable {
    public var tabs: [String]
    public var active: String
    public var floating: Bool
    public var compact: Bool
    public var collapsed: PanelAxis?
    public init(tabs: [String], active: String, floating: Bool = false, compact: Bool = false, collapsed: PanelAxis? = nil) {
        self.tabs = tabs
        self.active = active
        self.floating = floating
        self.compact = compact
        self.collapsed = collapsed
    }
}
public enum PanelPart: Sendable {
    case header, tab, dragHandle, actions, menu, divider, dropIndicator, surface
}
public struct PanelPartContext {
    public let part: PanelPart
    public let group: PanelGroup
    public let id: String
    public let selected: Bool
    public let label: String
}
public struct PanelAppearance {
    public typealias Rule = (inout PanelStyle) -> Void
    public typealias Component = @MainActor (PanelPartContext, AnyView) -> AnyView
    public var defaults = PanelStyle()
    public var workspace: Rule?
    public var group: ((PanelGroup, inout PanelStyle) -> Void)?
    public var panels: [String: Rule] = [:]
    public var component: Component?
    public var background: PanelBackground?
    /// Keep a shared background inside the docked or compact panel outlines.
    public var clipBackgroundToPanels = false
    public var dividerColor: Color?
    public var dividerThickness: CGFloat = 4
    public var dropColor: Color?
    public var dropRadius: CGFloat?
    public var dropOpacity: Double = 0.13
    public var reducedMotion = false
    public var reducedTransparency = false
    public var lowPower = false
    public init() {}

    public func resolve(_ context: PanelGroup, id: String? = nil) -> PanelStyle {
        var style = defaults
        workspace?(&style)
        group?(context, &style)
        panels[id ?? context.active]?(&style)
        if reducedTransparency {
            style.material = PanelMaterial(tint: style.material.tint)
        }
        return style
    }

    @MainActor @ViewBuilder func part<Content: View>(
        _ part: PanelPart, group: PanelGroup, id: String? = nil, label: String = "",
        @ViewBuilder content: () -> Content
    ) -> some View {
        if let component {
            let key = id ?? group.active
            let context = PanelPartContext(
                part: part, group: group, id: key, selected: key == group.active, label: label)
            component(context, AnyView(content()))
        } else {
            content()
        }
    }
}
