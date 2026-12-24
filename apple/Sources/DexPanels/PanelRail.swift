import SwiftUI

extension PanelWorkspace {
    func toggleTarget(_ id: String) -> Projection.Group? {
        guard !single, pair == nil, let geometry, !geometry.compact else { return nil }
        return geometry.groups.first {
            ($0.collapsible == true || $0.collapsed != nil) && $0.tabs.contains(id)
        }
    }

    func toggleGroup(_ id: String, select: Bool = false) {
        guard let group = toggleTarget(id) else { return }
        strip.dismiss()
        if group.collapsed == nil {
            store.collapse(id)
        } else {
            store.expand(id, select: select)
        }
        if store.lastError == nil { keyboardPane = store.focus }
    }

    func rail(_ group: PanelGroup, side: Bool) -> some View {
        let stack = side ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        return stack {
            ScrollViewReader { reader in
                ScrollView(side ? .vertical : .horizontal, showsIndicators: false) {
                    stack {
                        ForEach(group.tabs, id: \.self) { id in
                            if let panel = store.panel(id) {
                                railTab(panel, group: group, side: side).id(id)
                            }
                        }
                    }
                }
                .onChange(of: group.active, initial: true) { reader.scrollTo(group.active) }
            }
            Button { toggleGroup(group.active) } label: {
                Image(systemName: side ? "arrow.left.and.right" : "arrow.up.and.down")
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel(labels.expandGroup)
            .accessibilityIdentifier("expand-" + group.active)
        }
    }

    private func railTab(_ panel: Panel, group: PanelGroup, side: Bool) -> some View {
        let selected = panel.id == group.active
        let style = appearance.resolve(group, id: panel.source)
        let header = style.header
        let rule = style.collapse
        return Button {
            activateTab(panel.id, action: rule.click)
        } label: {
            let label = appearance.part(.tab, group: group, id: panel.id, label: panel.title) {
                if rule.tabs == .labels || panel.icon.isEmpty {
                    Text(rule.tabs == .icons ? String(panel.title.prefix(1)) : panel.title)
                } else if rule.tabs == .icons {
                    Image(systemName: panel.icon)
                } else {
                    Label(panel.title, systemImage: panel.icon)
                }
            }
            .font(header.font).lineLimit(1)
            .foregroundStyle(selected ? (header.color ?? theme.accent) : (header.inactive ?? theme.muted))
            .padding(.horizontal, 10)
            if rule.tabs == .icons {
                label.frame(width: 44, height: 44)
            } else if side {
                label.frame(width: 126, height: 44).rotationEffect(.degrees(90))
                    .frame(width: 44, height: 126)
            } else {
                label.frame(minWidth: 44, minHeight: 44)
            }
        }
        .background(selected ? (header.selection ?? theme.accent.opacity(0.14)) : .clear)
        .focused($keyboardPane, equals: panel.id)
        .onHover { inside in
            strip.hoverTab(panel.id, inside: inside, rule: rule) {
                activateTab(panel.id, action: rule.hover, hover: true)
            }
        }
        .accessibilityLabel(panel.title)
        .accessibilityHint(rule.click == .expand ? labels.expandGroup : "")
        .disabled(rule.click == .none)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier("rail-" + panel.id)
    }
}
