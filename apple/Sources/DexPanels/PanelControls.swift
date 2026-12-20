import SwiftUI

extension PanelWorkspace {
    func card(_ tabs: [String], active: String, compact: Bool, canPair: Bool) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                GeometryReader { available in
                    let width = min(tabWidths[active] ?? available.size.width, available.size.width)
                    HStack(spacing: 0) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(tabs, id: \.self) { id in
                                    if let panel = store.panel(id) {
                                        handle(panel, active: id == active, compact: compact)
                                    }
                                }
                            }.onGeometryChange(for: CGFloat.self) {
                                $0.size.width
                            } action: {
                                tabWidths[active] = $0
                            }
                        }.frame(width: width)
                        freeTitle(active)
                    }
                }.frame(height: 44)
                if store.canUndo && compact {
                    Button(action: store.undo) {
                        Image(systemName: "arrow.uturn.backward").frame(width: 44, height: 44)
                    }
                    .accessibilityLabel(labels.undo).accessibilityIdentifier("undo-layout")
                }
                Menu {
                    actions(active, canPair: canPair)
                } label: {
                    Image(systemName: "ellipsis.circle").frame(width: 44, height: 44)
                }
                .accessibilityLabel(labels.actions)
                .accessibilityValue(store.focus == active ? labels.focusedPane : "")
                .accessibilityIdentifier("actions-" + active)
            }.padding(.leading, 12).background(theme.surface)
                .overlay(alignment: .bottom) {
                    if store.focus == active && paneOrder.count > 1 {
                        Rectangle().fill(theme.accent).frame(height: 2).allowsHitTesting(false)
                    }
                }
            Divider()
            content(active).id(active).frame(maxWidth: .infinity, maxHeight: .infinity)
        }.background(theme.surface).clipShape(RoundedRectangle(cornerRadius: theme.radius))
    }

    @ViewBuilder
    func handle(_ panel: Panel, active: Bool, compact: Bool) -> some View {
        let space = token
        let label = Button {
            if !compact || pair != nil { store.select(panel.id) }
        } label: {
            Label(panel.title, systemImage: panel.icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(active ? theme.accent : theme.muted)
                .frame(minHeight: 44)
        }.accessibilityAddTraits(active ? .isSelected : [])
        Group {
            if panel.policy.drag && panel.policy.move {
                label.simultaneousGesture(holdAndDrag(panel.id))
            } else {
                label
            }
        }
        .focused($keyboardPane, equals: panel.id)
        .accessibilityIdentifier("tab-" + panel.id)
        .onGeometryChange(for: CGRect.self) {
            $0.frame(in: .named(space))
        } action: {
            tabFrames[panel.id] = $0
        }
    }

    var switcher: some View {
        let space = token
        let visible = store.order.count > 5 ? Array(store.order.prefix(4)) : store.order
        return HStack(spacing: 0) {
            ForEach(visible, id: \.self) { id in
                if let p = store.panel(id) {
                    switchButton(p)
                        .onDisappear { switchFrames.removeValue(forKey: id) }
                        .onGeometryChange(for: CGRect.self) {
                            $0.frame(in: .named(space))
                        } action: {
                            switchFrames[id] = $0
                        }
                }
            }
            if store.order.count > 5 {
                Menu {
                    ForEach(store.order.dropFirst(4), id: \.self) { id in
                        Button(store.panel(id)?.title ?? id) { store.select(id) }
                    }
                } label: {
                    Label(labels.more, systemImage: "ellipsis").labelStyle(.iconOnly).frame(
                        minWidth: 44, minHeight: 44)
                }
            }
        }.padding(.vertical, 5).background(theme.surface).overlay(alignment: .top) { Divider() }
    }

    @ViewBuilder
    private func switchButton(_ panel: Panel) -> some View {
        let selected = panel.id == store.focus
        let b = Button {
            store.select(panel.id)
        } label: {
            VStack(spacing: 4) {
                Image(systemName: panel.icon).font(.system(size: 18, weight: .medium))
                Text(panel.title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.75)
            }.frame(maxWidth: .infinity, minHeight: 49)
                .foregroundStyle(selected ? theme.accent : theme.muted)
                .background(
                    selected ? theme.accent.opacity(0.10) : .clear, in: .rect(cornerRadius: theme.radius))
        }.accessibilityIdentifier("switch-" + panel.id).accessibilityAddTraits(selected ? .isSelected : [])
        if panel.policy.move && panel.policy.drag {
            b.simultaneousGesture(holdAndDrag(panel.id))
        } else {
            b
        }
    }
}
