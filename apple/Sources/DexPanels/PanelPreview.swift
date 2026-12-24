import SwiftUI

extension PanelWorkspace {
    func dismissPreview() {
        hoverTask?.cancel()
        hoverTask = nil
        preview = nil
        keepPreview = false
    }

    func activateTab(_ id: String, action: PanelCollapse.Action, hover: Bool = false) {
        hoverTask?.cancel()
        guard toggleTarget(id)?.collapsed != nil else { return }
        switch action {
        case .expand:
            toggleGroup(id, select: true)
        case .overlay:
            if keepPreview && preview == id {
                dismissPreview()
            } else {
                preview = id
                keepPreview = !hover
            }
        case .none: break
        }
    }

    func hoverTab(_ id: String, rule: PanelCollapse, inside: Bool) {
        guard !keepPreview, rule.hover != .none else { return }
        if !inside {
            leavePreview()
            return
        }
        hoverTask?.cancel()
        hoverTask = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(min(5000, max(0, rule.hoverDelay))))
            guard !Task.isCancelled, !keepPreview else { return }
            activateTab(id, action: rule.hover, hover: true)
        }
    }

    private func leavePreview() {
        hoverTask?.cancel()
        guard preview != nil, !keepPreview else { return }
        hoverTask = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(180))
            if !Task.isCancelled && !keepPreview { dismissPreview() }
        }
    }

    @ViewBuilder func dockedGroup(_ group: Projection.Group) -> some View {
        let axis = group.collapsed.flatMap(PanelAxis.init)
        let showing = preview.flatMap { group.tabs.contains($0) && axis != nil ? $0 : nil }
        let hidden = axis != nil && showing == nil
        let frame = group.overlay ?? group.rect
        card(group.tabs, active: group.active, compact: false, canPair: true, floating: group.floating,
             collapsed: axis, showing: showing)
            .frame(width: frame.w, height: frame.h)
            .shadow(radius: group.floating || showing != nil ? 9 : 0)
            .opacity(hidden ? 0 : 1)
            .accessibilityHidden(hidden).allowsHitTesting(!hidden)
            .onHover { inside in
                guard showing != nil else { return }
                if inside { hoverTask?.cancel() } else { leavePreview() }
            }
            .simultaneousGesture(TapGesture().onEnded {
                if showing != nil && preview != nil { keepPreview = true }
            }, including: showing == nil ? .subviews : .all)
            .offset(x: frame.x, y: frame.y)
            .zIndex(showing != nil ? 6 : group.floating ? 3 : 0)
        if let axis {
            let context = PanelGroup(tabs: group.tabs, active: group.active, collapsed: axis)
            let style = effectiveAppearance.resolve(context, id: store.source(group.active))
            rail(context, side: axis == .x)
                .modifier(PanelSurface(group: context, appearance: effectiveAppearance, style: style,
                    theme: theme, focused: store.focus == group.active, dragging: false, motion: motion))
                .frame(width: group.rect.w, height: group.rect.h)
                .offset(x: group.rect.x, y: group.rect.y)
                .zIndex(preview == nil ? 0 : 5)
        }
    }

    func previewHeader(_ id: String) -> some View {
        HStack(spacing: 0) {
            Text(store.panel(id)?.title ?? id).font(.subheadline.bold()).lineLimit(1)
            Spacer()
            Button { toggleGroup(id, select: true) } label: {
                Image(systemName: "pin").frame(width: 44, height: 44)
            }.accessibilityLabel(labels.pinOpen).accessibilityIdentifier("pin-" + id)
            Button {
                dismissPreview()
                keyboardPane = id
            } label: {
                Image(systemName: "xmark").frame(width: 44, height: 44)
            }.accessibilityLabel(labels.closePreview).accessibilityIdentifier("close-preview")
                .keyboardShortcut(.cancelAction)
        }.padding(.leading, 14)
    }
}
