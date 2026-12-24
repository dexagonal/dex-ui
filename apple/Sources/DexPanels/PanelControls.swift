import SwiftUI

extension View {
    func panelSeparator(_ line: HeaderSeparator, bottom: Bool = false, focusColor: Color? = nil) -> some View {
        padding(bottom ? .top : .bottom, line.extent)
            .overlay(alignment: bottom ? .top : .bottom) {
                if line.extent > 0 {
                    Rectangle().fill(line.color ?? focusColor ?? Color(uiColor: .separator))
                        .frame(height: line.extent).allowsHitTesting(false).accessibilityHidden(true)
                }
            }
    }
}

extension PanelWorkspace {
    func card(_ tabs: [String], active: String, compact: Bool, canPair: Bool, floating: Bool = false,
              collapsed: PanelAxis? = nil, showing: String? = nil)
        -> some View
    {
        let group = PanelGroup(tabs: tabs, active: active, floating: floating, compact: compact, collapsed: collapsed)
        let style = effectiveAppearance.resolve(group, id: store.source(showing ?? active))
        let h = style.header
        return VStack(spacing: 0) {
            if let showing {
                previewHeader(showing).panelSeparator(h.separator)
            } else if h.position == .top && collapsed == nil {
                header(group, h, canPair)
            }
            panelBody(active, headerHidden: h.position == .hidden && collapsed == nil)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .opacity(showing == nil || showing == active ? 1 : 0)
                .allowsHitTesting(showing == nil || showing == active)
                .accessibilityHidden(showing != nil && showing != active)
                .overlay {
                    if let showing, showing != active {
                        panelBody(showing, headerHidden: false)
                    }
                }
                .overlay(alignment: .bottomTrailing) {
                    if floating, store.panel(active)?.policy.resize == true {
                        resizeCorner(active)
                    }
                }
            if h.position == .bottom && collapsed == nil {
                header(group, h, canPair)
            }
        }
        .modifier(
            PanelSurface(
                group: group, appearance: effectiveAppearance, style: style, theme: theme,
                focused: store.focus == active, dragging: titleDrag?.id == active, motion: motion,
                contributesOutline: collapsed == nil))
    }

    @ViewBuilder private func panelBody(_ id: String, headerHidden: Bool) -> some View {
        if let panel = store.panel(id) {
            let view = content(panel.source, id).id(id)
            if headerHidden {
                view.focusable().focused($keyboardPane, equals: id)
            } else {
                view
            }
        }
    }

    private func header(_ group: PanelGroup, _ h: PanelHeader, _ canPair: Bool) -> some View {
        let id = group.active
        let title = store.panel(id)?.title ?? id
        return appearance.part(.header, group: group, label: title) {
            HStack(spacing: 0) {
                if h.grip == .left { grip(group, h) }
                GeometryReader { available in
                    let width = min(tabWidths[id] ?? available.size.width, available.size.width)
                    HStack(spacing: 0) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: bounded(h.tabGap, 8, 50)) {
                                ForEach(group.tabs, id: \.self) { tab in
                                    if let panel = store.panel(tab) { handle(panel, group) }
                                }
                            }.onGeometryChange(for: CGFloat.self) {
                                $0.size.width
                            } action: {
                                tabWidths[id] = $0
                            }
                        }.frame(width: width)
                        freeTitle(id, enabled: h.drag.titleEnabled)
                    }
                }
                appearance.part(.actions, group: group, label: labels.actions) {
                    HStack(spacing: 0) {
                        if store.canUndo && group.compact {
                            Button(action: store.undo) {
                                Image(systemName: "arrow.uturn.backward").frame(width: 44, height: 44)
                            }
                            .accessibilityLabel(labels.undo).accessibilityIdentifier("undo-layout")
                        }
                        Menu {
                            appearance.part(.menu, group: group, label: labels.actions) {
                                actions(id, canPair: canPair)
                            }
                        } label: {
                            // The menu owns the label. A second accessible icon can intercept its hit test.
                            Image(systemName: "ellipsis.circle").frame(width: 44, height: 44)
                                .accessibilityHidden(true)
                        }.accessibilityLabel(labels.actions)
                            .accessibilityValue(store.focus == id ? labels.focusedPane : "")
                            .accessibilityIdentifier("actions-" + id)
                    }
                }
                if h.grip == .right { grip(group, h) }
            }.padding(.leading, bounded(h.padding, 12, 80))
        }.frame(height: h.extent).background(h.background ?? .clear)
            .panelSeparator(h.separator, bottom: h.position == .bottom,
                            focusColor: store.focus == id && paneOrder.count > 1 ? theme.accent : nil)
    }

    @ViewBuilder private func grip(_ group: PanelGroup, _ h: PanelHeader) -> some View {
        let id = group.active
        if let policy = store.panel(id)?.policy, policy.move, policy.drag, h.drag.handleEnabled {
            appearance.part(.dragHandle, group: group, label: labels.titleBar) {
                Image(systemName: "line.3.horizontal").foregroundStyle(theme.muted)
            }.frame(width: 44, height: 44).contentShape(Rectangle()).gesture(motion(id))
                .accessibilityLabel(labels.titleBar).accessibilityIdentifier("grip-" + id)
        }
    }

    @ViewBuilder private func handle(_ panel: Panel, _ group: PanelGroup) -> some View {
        let space = token
        let id = panel.id
        let active = id == group.active
        let h = appearance.resolve(group, id: panel.source).header
        let label = Button {
            if !group.compact || pair != nil { store.select(id) }
        } label: {
            appearance.part(.tab, group: group, id: id, label: panel.title) {
                Label(panel.title, systemImage: panel.icon)
            }.font(h.font).foregroundStyle(
                active ? (h.color ?? theme.accent) : (h.inactive ?? theme.muted)
            )
            .padding(.horizontal, bounded(h.tabPadding, 0, 60))
            .frame(minHeight: 36)
            .background {
                if active { tabSelection(h) }
            }.frame(minHeight: 44)
        }.accessibilityLabel(panel.title).accessibilityAddTraits(active ? .isSelected : [])
        Group {
            if panel.policy.drag && panel.policy.move && h.drag.tabsEnabled {
                label.simultaneousGesture(holdAndDrag(id))
            } else {
                label
            }
        }
        .focused($keyboardPane, equals: id)
        .accessibilityIdentifier("tab-" + id)
        .onGeometryChange(for: CGRect.self) {
            $0.frame(in: .named(space))
        } action: {
            tabFrames[id] = $0
        }
        .onDisappear { tabFrames.removeValue(forKey: id) }
    }

    @ViewBuilder private func tabSelection(_ h: PanelHeader) -> some View {
        let color = h.selection ?? theme.accent.opacity(0.12)
        switch h.tabStyle {
        case .plain: EmptyView()
        case .pill: Capsule().fill(color)
        case .boxed: RoundedRectangle(cornerRadius: 6).fill(color).stroke(theme.accent, lineWidth: 1)
        case .underline:
            VStack {
                Spacer()
                theme.accent.frame(height: 2)
            }
        }
    }
}
