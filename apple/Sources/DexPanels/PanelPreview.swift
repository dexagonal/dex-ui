import SwiftUI

@MainActor @Observable
final class StripPreview {
    private(set) var id: String?
    private var sticky = false
    private var hovered: String?
    @ObservationIgnored private var timer: Task<Void, Never>?

    func dismiss() {
        timer?.cancel()
        timer = nil
        hovered = nil
        id = nil
        sticky = false
    }

    func overlay(_ tab: String, hover: Bool) {
        let closing = sticky && tab == id
        dismiss()
        if !closing {
            id = tab
            sticky = !hover
            if hover { hovered = tab }
        }
    }

    func keep(_ tab: String) {
        guard id == tab else { return }
        timer?.cancel()
        sticky = true
    }

    func hoverTab(_ tab: String, inside: Bool, rule: PanelCollapse, activate: @escaping @MainActor () -> Void) {
        guard !sticky else { return }
        if !inside {
            // Another tab's enter can arrive before this tab's exit.
            if hovered == tab {
                hovered = nil
                leave()
            }
            return
        }
        timer?.cancel()
        hovered = tab
        guard tab != id else { return }
        id = nil
        guard rule.hover != .none else { return }
        timer = Task {
            try? await Task.sleep(for: .milliseconds(min(5000, max(0, rule.hoverDelay))))
            if !Task.isCancelled { activate() }
        }
    }

    func hoverBody(_ tab: String, inside: Bool) {
        guard id == tab, !sticky else { return }
        if inside {
            hovered = nil
            timer?.cancel()
        } else if hovered == nil {
            leave()
        }
    }

    private func leave() {
        timer?.cancel()
        guard id != nil else { return }
        timer = Task {
            try? await Task.sleep(for: .milliseconds(180))
            if !Task.isCancelled { dismiss() }
        }
    }
}

extension PanelWorkspace {
    func activateTab(_ id: String, action: PanelCollapse.Action, hover: Bool = false) {
        guard toggleTarget(id)?.collapsed != nil else { return }
        switch action {
        case .expand: toggleGroup(id, select: true)
        case .overlay: strip.overlay(id, hover: hover)
        case .none: break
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
                if let showing { strip.hoverBody(showing, inside: inside) }
            }
            .simultaneousGesture(TapGesture().onEnded {
                if let showing { strip.keep(showing) }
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
                strip.dismiss()
                keyboardPane = id
            } label: {
                Image(systemName: "xmark").frame(width: 44, height: 44)
            }.accessibilityLabel(labels.closePreview).accessibilityIdentifier("close-preview")
                .keyboardShortcut(.cancelAction)
        }.padding(.leading, 14)
    }
}
