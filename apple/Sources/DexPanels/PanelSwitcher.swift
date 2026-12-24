import SwiftUI

extension PanelWorkspace {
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
        let group = PanelGroup(tabs: store.order, active: store.focus, compact: true)
        let h = appearance.resolve(group, id: panel.source).header
        let b = Button {
            store.select(panel.id)
        } label: {
            appearance.part(.tab, group: group, id: panel.id, label: panel.title) {
                VStack(spacing: 4) {
                    Image(systemName: panel.icon).font(.system(size: 18, weight: .medium))
                    Text(panel.title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.75)
                }.frame(maxWidth: .infinity, minHeight: 49)
                    .foregroundStyle(selected ? (h.color ?? theme.accent) : (h.inactive ?? theme.muted))
                    .background(
                        selected ? (h.selection ?? theme.accent.opacity(0.10)) : .clear,
                        in: .rect(cornerRadius: h.tabStyle == .pill ? 28 : theme.radius))
            }
        }.accessibilityLabel(panel.title).accessibilityIdentifier("switch-" + panel.id)
            .accessibilityAddTraits(
                selected ? .isSelected : [])
        if panel.policy.move && panel.policy.drag && h.drag.tabsEnabled {
            b.simultaneousGesture(holdAndDrag(panel.id))
        } else {
            b
        }
    }
}
