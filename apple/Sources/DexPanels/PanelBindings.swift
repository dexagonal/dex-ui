import SwiftUI

public enum PanelAction: String, CaseIterable, Codable, Sendable {
    case previous, next, previousPane, nextPane, undo, redo, earlier, later, settings
    case splitRight, splitBelow, clone, closeCopy, toggleGroup
    func title(_ text: PanelLabels) -> String {
        switch self {
        case .previous: text.previous
        case .next: text.next
        case .previousPane: text.previousPane
        case .nextPane: text.nextPane
        case .undo: text.undo
        case .redo: text.redo
        case .earlier: text.earlier
        case .later: text.later
        case .settings: text.settings
        case .splitRight: text.splitRight
        case .splitBelow: text.splitBelow
        case .clone: text.clone
        case .closeCopy: text.closeCopy
        case .toggleGroup: text.toggleGroup
        }
    }
}

public enum PanelModifiers: String, CaseIterable, Codable, Sendable {
    case optionShift = "Alt + Shift"
    case controlShift = "Control + Shift"
    case commandShift = "Command + Shift"
    case controlOption = "Control + Alt"

    var symbols: String {
        switch self {
        case .optionShift: "⌥⇧"
        case .controlShift: "⌃⇧"
        case .commandShift: "⇧⌘"
        case .controlOption: "⌃⌥"
        }
    }

    var flags: EventModifiers {
        switch self {
        case .optionShift: [.option, .shift]
        case .controlShift: [.control, .shift]
        case .commandShift: [.command, .shift]
        case .controlOption: [.control, .option]
        }
    }
}

public struct PanelChord: Codable, Hashable, Sendable {
    public var key: String
    public var modifiers: PanelModifiers
    public init(_ key: String, modifiers: PanelModifiers = .optionShift) {
        self.key = key.lowercased()
        self.modifiers = modifiers
    }
    var title: String { modifiers.symbols + key.capitalized }
    static let keys = ["←", "→", "↑", "↓", "space"] + "abcdefghijklmnopqrstuvwxyz0123456789".map(String.init)
    var shortcut: KeyboardShortcut? {
        guard Self.keys.contains(key), let character = key.first else { return nil }
        let k: KeyEquivalent = switch key {
        case "←": .leftArrow
        case "→": .rightArrow
        case "↑": .upArrow
        case "↓": .downArrow
        case "space": .space
        default: KeyEquivalent(character)
        }
        return KeyboardShortcut(k, modifiers: modifiers.flags)
    }
}

public struct PanelBindings: Codable, Equatable, Sendable {
    public var values: [PanelAction: PanelChord] = [
        .previous: .init("←"), .next: .init("→"), .previousPane: .init("↑"), .nextPane: .init("↓"),
        .undo: .init("z"), .redo: .init("y"),
        .earlier: .init("b"), .later: .init("a"), .settings: .init("k"),
        .splitRight: .init("l"), .splitBelow: .init("d"), .clone: .init("c"), .closeCopy: .init("x"),
        .toggleGroup: .init("h"),
    ]
    public init() {}
    public var valid: Bool {
        values.values.allSatisfy { PanelChord.keys.contains($0.key) }
            && Set(values.values).count == values.count
    }
}

extension PanelWorkspace {
    var shortcuts: some View {
        HStack {
            ForEach(PanelAction.allCases, id: \.self) { action in
                if let shortcut = store.bindings.values[action]?.shortcut,
                    store.allows(action, for: keyboardPane ?? store.focus),
                    action != .toggleGroup || toggleTarget(preview ?? keyboardPane ?? store.focus) != nil,
                    action != .settings || settings != nil
                {
                    Button(action.title(labels)) { invoke(action) }.keyboardShortcut(shortcut)
                        .accessibilityHidden(true)
                        .allowsHitTesting(false)
                }
            }
        }.frame(width: 0, height: 0).hidden().accessibilityHidden(true)
    }

    var paneOrder: [String] {
        if let geometry, !geometry.compact, !single, pair == nil { return geometry.paneOrder }
        if let pair, let primary = comparisonPrimary(workspaceSize) { return [primary, pair] }
        return [store.focus]
    }

    func focusPane(from id: String, next: Bool) {
        let panes = paneOrder
        guard panes.count > 1, let index = panes.firstIndex(of: id) ?? panes.firstIndex(of: store.focus)
        else { return }
        focusTab(panes[(index + panes.count + (next ? 1 : -1)) % panes.count])
    }

    private func focusTab(_ id: String) {
        store.select(id)
        keyboardPane = id
    }

    private func invoke(_ action: PanelAction) {
        switch action {
        case .undo: store.undo()
        case .redo: store.redo()
        case .settings: settings?()
        case .toggleGroup: toggleGroup(preview ?? keyboardPane ?? store.focus, select: preview != nil)
        case .splitRight, .splitBelow, .clone, .closeCopy:
            editView(action, id: keyboardPane ?? store.focus)
        case .previousPane, .nextPane:
            focusPane(from: keyboardPane ?? store.focus, next: action == .nextPane)
        case .previous, .next:
            let i = store.order.firstIndex(of: store.focus) ?? 0
            let delta = action == .next ? 1 : -1
            focusTab(store.order[(i + delta + store.order.count) % store.order.count])
        case .earlier, .later:
            store.step(store.focus, by: action == .earlier ? -1 : 1)
        }
    }
}
