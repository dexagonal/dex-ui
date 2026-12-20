import SwiftUI

public enum PanelAction: String, CaseIterable, Codable, Sendable {
    case previous, next, undo, redo, earlier, later, settings
    func title(_ text: PanelLabels) -> String {
        switch self {
        case .previous: text.previous
        case .next: text.next
        case .undo: text.undo
        case .redo: text.redo
        case .earlier: text.earlier
        case .later: text.later
        case .settings: text.settings
        }
    }
}

public enum PanelModifiers: String, CaseIterable, Codable, Sendable {
    case optionShift = "⌥ ⇧"
    case controlShift = "⌃ ⇧"
    case commandShift = "⌘ ⇧"
    case controlOption = "⌃ ⌥"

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
    static let keys = ["←", "→"] + "abcdefghijklmnopqrstuvwxyz0123456789".map(String.init)
    var shortcut: KeyboardShortcut? {
        guard Self.keys.contains(key), let character = key.first else { return nil }
        let k: KeyEquivalent = key == "←" ? .leftArrow : key == "→" ? .rightArrow : KeyEquivalent(character)
        return KeyboardShortcut(k, modifiers: modifiers.flags)
    }
}

public struct PanelBindings: Codable, Equatable, Sendable {
    public var values: [PanelAction: PanelChord] = [
        .previous: .init("←"), .next: .init("→"), .undo: .init("z"), .redo: .init("y"),
        .earlier: .init("b"), .later: .init("a"), .settings: .init("k"),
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
                    action != .settings || settings != nil
                {
                    Button(action.title(labels)) { invoke(action) }.keyboardShortcut(shortcut)
                        .accessibilityHidden(true)
                        .allowsHitTesting(false)
                }
            }
        }.frame(width: 0, height: 0).hidden().accessibilityHidden(true)
    }

    private func invoke(_ action: PanelAction) {
        switch action {
        case .undo: store.undo()
        case .redo: store.redo()
        case .settings: settings?()
        case .previous, .next:
            let i = store.order.firstIndex(of: store.focus) ?? 0
            let delta = action == .next ? 1 : -1
            store.select(store.order[(i + delta + store.order.count) % store.order.count])
        case .earlier, .later:
            store.step(store.focus, by: action == .earlier ? -1 : 1)
        }
    }
}
