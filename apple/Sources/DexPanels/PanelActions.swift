import SwiftUI

extension PanelWorkspace {
    func editView(_ action: PanelAction, id: String) {
        switch action {
        case .splitRight, .splitBelow:
            guard store.split(id, axis: action == .splitRight ? .x : .y) != nil else { return }
            pair = nil
            single = false
        case .clone: store.clone(id)
        case .closeCopy: store.closeCopy(id)
        default: return
        }
        if store.lastError == nil { keyboardPane = store.focus }
    }

    private func viewButton(_ action: PanelAction, _ id: String) -> some View {
        Button {
            editView(action, id: id)
        } label: {
            Text(action.title(labels))
            if let chord = store.bindings.values[action] { Text(chord.title) }
        }
    }

    @ViewBuilder
    func actions(_ id: String, canPair: Bool) -> some View {
        if let target = toggleTarget(id) {
            Button {
                toggleGroup(id)
            } label: {
                Text(target.collapsed == nil ? labels.collapseGroup : labels.expandGroup)
                if let chord = store.bindings.values[.toggleGroup] { Text(chord.title) }
            }
        }
        ForEach([PanelAction.splitRight, .splitBelow, .clone, .closeCopy], id: \.self) { action in
            if store.allows(action, for: id) { viewButton(action, id) }
        }
        if paneOrder.count > 1 {
            ForEach([PanelAction.previousPane, .nextPane], id: \.self) { action in
                Button {
                    focusPane(from: id, next: action == .nextPane)
                } label: {
                    Text(action.title(labels))
                    if let chord = store.bindings.values[action] {
                        Text(chord.title)
                    }
                }
            }
        }
        if store.canUndo { Button(labels.undo, action: store.undo) }
        if store.canRedo { Button(labels.redo, action: store.redo) }
        if canPair {
            if geometry?.compact == false {
                Button(labels.showAll) {
                    pair = nil
                    single = false
                }
            }
            Button(labels.single) {
                pair = nil
                single = true
                store.select(id)
            }
            Menu(labels.compare) {
                ForEach(store.panels.filter { $0.id != id }) { p in
                    Button(p.title) {
                        store.select(id)
                        pairAnchor = id
                        pair = p.id
                    }
                }
            }
        }
        Menu(labels.inspect) {
            ForEach(store.panels.filter { $0.id != id }) { p in
                Button(p.title) { sheet = p }
            }
        }
        if let p = store.panel(id), p.policy.move {
            if geometry?.compact == false && !single && pair == nil {
                if store.floating(id) != nil {
                    Button(labels.dock) { store.dock(id) }
                } else if p.policy.float {
                    Button(labels.floating) { store.float(id) }
                }
            }
            if geometry?.compact != false || single || pair != nil {
                let index = store.order.firstIndex(of: id) ?? 0
                Button(labels.earlier) { store.step(id, by: -1) }.disabled(index == 0)
                Button(labels.later) { store.step(id, by: 1) }.disabled(index + 1 == store.order.count)
            }
            if geometry != nil {
                Menu(labels.move) {
                    ForEach(store.panels.filter { $0.id != id && store.floating($0.id) == nil }) { other in
                        Menu(other.title) {
                            ForEach(PanelEdge.allCases, id: \.self) { edge in
                                Button(labels.edges[edge] ?? edge.rawValue) {
                                    store.move(id, to: other.id, edge: edge)
                                    pair = nil
                                    single = false
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

func snappedOffset(_ value: CGFloat, low: CGFloat, high: CGFloat, stops: [CGFloat]) -> CGFloat {
    let offset = min(high, max(low, value))
    var best = offset
    var distance = CGFloat.infinity
    for stop in stops {
        let delta = abs(offset - stop)
        if delta <= 5 && delta < distance && stop >= low && stop <= high {
            best = stop
            distance = delta
        }
    }
    return best
}

struct PanelDivider: View {
    let horizontal: Bool
    let extent, offset, span, low, high: CGFloat
    let enabled: Bool
    let label: String
    let theme: PanelTheme
    let appearance: PanelAppearance
    let active: String
    var guides: [CGFloat] = []
    var toggle: (() -> Void)?
    let change: (CGFloat) -> Void
    @GestureState private var movement: CGFloat = 0

    private func value(_ amount: CGFloat) -> CGFloat {
        let stops = guides + [span / 2, span / 3, 2 * span / 3]
        return snappedOffset(offset + amount, low: low, high: high, stops: stops) / span
    }

    var body: some View {
        ZStack {
            Color.clear
            let thickness = bounded(appearance.dividerThickness, 4, 24)
            appearance.part(.divider, group: .init(tabs: [active], active: active), label: label) {
                Capsule().fill(
                    enabled || toggle != nil ? (appearance.dividerColor ?? theme.muted.opacity(0.5)) : Color.clear
                )
                .frame(width: horizontal ? thickness : 32, height: horizontal ? 32 : thickness)
            }
            if movement != 0 {
                theme.accent.frame(width: horizontal ? 3 : nil, height: horizontal ? nil : 3)
                    .offset(
                        x: horizontal ? value(movement) * span - offset : 0,
                        y: horizontal ? 0 : value(movement) * span - offset)
            }
        }.frame(width: horizontal ? extent : nil, height: horizontal ? nil : extent)
            .contentShape(Rectangle().inset(by: enabled ? -16 : 0))
            .gesture(
                DragGesture(minimumDistance: 3, coordinateSpace: .global)
                    .updating($movement) { v, s, _ in
                        if enabled { s = horizontal ? v.translation.width : v.translation.height }
                    }
                    .onEnded { v in
                        if enabled { change(value(horizontal ? v.translation.width : v.translation.height)) }
                    }
            )
            .simultaneousGesture(TapGesture(count: 2).onEnded { toggle?() })
            .allowsHitTesting(enabled || toggle != nil).accessibilityElement().accessibilityLabel(label)
            .accessibilityValue(Text(value(0), format: .percent.precision(.fractionLength(0))))
            .accessibilityAdjustableAction { d in if enabled { change(value(d == .increment ? 24 : -24)) }
            }
            .accessibilityHidden(!enabled)
    }
}
