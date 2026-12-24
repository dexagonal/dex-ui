import SwiftUI

public struct PanelPolicy: Codable, Equatable, Sendable {
    public var move = true
    public var drag = true
    public var resize = true
    public var transfer = true
    public var float = true
    public var split = false
    public var clone = false
    public var minWidth = 168.0
    public var minHeight = 120.0
    public init() {}
}

public struct Panel: Identifiable, Sendable {
    public let id: String
    public let source: String
    public let title: String
    public let icon: String
    public let policy: PanelPolicy

    public init(_ id: String, title: String, icon: String, policy: PanelPolicy = .init()) {
        self.id = id
        self.source = id
        self.title = title
        self.icon = icon
        self.policy = policy
    }

    init(copy id: String, of panel: Panel) {
        self.id = id
        source = panel.id
        title = panel.title + " · " + String(id.split(separator: ".").last ?? Substring(id))
        icon = panel.icon
        policy = panel.policy
    }
}

public enum PanelAxis: String, Sendable { case x, y }

public enum PanelEdge: String, CaseIterable, Sendable {
    case left, right, top, bottom, stack, before, after
}

public struct PanelLabels: Sendable {
    public var move = "Move"
    public var adjust = "Resize panels"
    public var split = "Split into a new pane"
    public var splitRight = "Split right"
    public var splitBelow = "Split below"
    public var clone = "Clone as tab"
    public var closeCopy = "Close copy"
    public var collapseGroup = "Collapse group"
    public var expandGroup = "Expand group"
    public var toggleGroup = "Collapse or expand group"
    public var pinOpen = "Pin open"
    public var closePreview = "Close preview"
    public var actions = "Panel actions"
    public var earlier = "Move earlier"
    public var later = "Move later"
    public var inspect = "Open in sheet"
    public var done = "Done"
    public var undo = "Undo layout"
    public var redo = "Redo layout"
    public var floating = "Float panel"
    public var dock = "Dock panel"
    public var titleBar = "Drag panel"
    public var previous = "Previous panel"
    public var next = "Next panel"
    public var previousPane = "Previous pane"
    public var nextPane = "Next pane"
    public var focusedPane = "Focused pane"
    public var keyboard = "Keyboard shortcuts"
    public var settings = "Workspace settings"
    public var policies = "Panel permissions"
    public var current = "Panel"
    public var drag = "Drag"
    public var resize = "Resize"
    public var clear = "Unassigned"
    public var conflict = "Another action already uses this shortcut."
    public var reset = "Restore defaults"
    public var keys = "Key"
    public var modifiers = "Modifiers"
    public var resetLayout = "Reset layout"
    public var compare = "Compare"
    public var single = "Single panel"
    public var showAll = "Full layout"
    public var more = "More"
    public var restricted = "This change is unavailable."
    public var edges: [PanelEdge: String] = [
        .left: "Left", .right: "Right", .top: "Above", .bottom: "Below",
        .stack: "As a tab", .before: "Before", .after: "After",
    ]
    public init() {}
}

public struct PanelTheme {
    public var surface = Color(uiColor: .systemBackground)
    public var canvas = Color(uiColor: .secondarySystemBackground)
    public var foreground = Color.primary
    public var muted = Color.secondary
    public var accent = Color.accentColor
    public var radius: CGFloat = 12
    public var gap: CGFloat = 12
    public init() {}
}
