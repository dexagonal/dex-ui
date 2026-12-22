import SwiftUI

/// Optional preferences UI. Only enable policy editing in an app where the user owns those rules.
public struct PanelSettings: View {
    @ObservedObject private var store: PanelStore
    private let labels: PanelLabels
    private let editPolicies: Bool
    private let initial: Data?
    @Environment(\.dismiss) private var dismiss
    @State private var selected: String
    @State private var error: String?

    public init(
        store: PanelStore, labels: PanelLabels = .init(), editPolicies: Bool = false, initial: Data? = nil
    ) {
        self.store = store
        self.labels = labels
        self.editPolicies = editPolicies
        self.initial = initial
        _selected = State(initialValue: store.source(store.focus))
    }

    public var body: some View {
        NavigationStack {
            Form {
                if editPolicies {
                    Section(labels.policies) {
                        Picker(labels.current, selection: $selected) {
                            ForEach(store.registered) { p in Text(p.title).tag(p.id) }
                        }
                        flag(labels.move, \.move)
                        flag(labels.drag, \.drag)
                        flag(labels.resize, \.resize)
                        flag(labels.split, \.split)
                        flag(labels.clone, \.clone)
                        flag(labels.floating, \.float)
                    }
                }
                Section(labels.keyboard) {
                    ForEach(PanelAction.allCases, id: \.self) { action in
                        DisclosureGroup {
                            Picker(labels.keys, selection: key(action)) {
                                Text(labels.clear).tag("")
                                ForEach(PanelChord.keys, id: \.self) { Text($0.capitalized).tag($0) }
                            }
                            if store.bindings.values[action] != nil {
                                Picker(labels.modifiers, selection: modifiers(action)) {
                                    ForEach(PanelModifiers.allCases, id: \.self) { m in Text(m.symbols).tag(m)
                                    }
                                }
                            }
                        } label: {
                            HStack {
                                Text(action.title(labels))
                                Spacer()
                                if let chord = store.bindings.values[action] {
                                    Text(chord.title)
                                        .foregroundStyle(.secondary)
                                } else {
                                    Text(labels.clear).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    Button(labels.reset) { try? store.bind(PanelBindings()) }
                }
                if let initial {
                    Button(labels.resetLayout) {
                        do {
                            try store.restore(initial)
                            dismiss()
                        } catch { self.error = labels.restricted }
                    }
                }
            }
            .navigationTitle(labels.settings)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(labels.done) { dismiss() } } }
            .alert(
                error ?? labels.restricted,
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button(labels.done) { error = nil }
            }
        }
    }

    private func flag(_ title: String, _ path: WritableKeyPath<PanelPolicy, Bool>) -> some View {
        Toggle(
            title,
            isOn: Binding(
                get: { store.panel(selected)?.policy[keyPath: path] ?? false },
                set: { value in
                    guard var rule = store.panel(selected)?.policy else { return }
                    rule[keyPath: path] = value
                    do { try store.configure([selected: rule]) } catch { self.error = labels.restricted }
                }
            ))
    }

    private func apply(_ action: PanelAction, _ chord: PanelChord?) {
        var next = store.bindings
        next.values[action] = chord
        do { try store.bind(next) } catch { self.error = labels.conflict }
    }
    private func key(_ action: PanelAction) -> Binding<String> {
        Binding(
            get: { store.bindings.values[action]?.key ?? "" },
            set: { key in
                let modifiers = store.bindings.values[action]?.modifiers ?? .optionShift
                apply(action, key.isEmpty ? nil : PanelChord(key, modifiers: modifiers))
            })
    }
    private func modifiers(_ action: PanelAction) -> Binding<PanelModifiers> {
        Binding(
            get: { store.bindings.values[action]?.modifiers ?? .optionShift },
            set: {
                guard let key = store.bindings.values[action]?.key else { return }
                apply(action, PanelChord(key, modifiers: $0))
            })
    }
}
