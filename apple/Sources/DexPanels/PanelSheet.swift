import SwiftUI

extension PanelWorkspace {
    func sheetContent(_ panel: Panel) -> some View {
        let group = PanelGroup(tabs: [panel.id], active: panel.id, floating: true, compact: true)
        let style = effectiveAppearance.resolve(group, id: panel.source)
        let h = style.header
        let bar = appearance.part(.header, group: group, label: panel.title) {
            HStack {
                appearance.part(.tab, group: group, label: panel.title) {
                    Label(panel.title, systemImage: panel.icon)
                }.font(h.font).foregroundStyle(h.color ?? theme.foreground)
                Spacer()
                appearance.part(.actions, group: group, label: labels.done) {
                    Button(labels.done) { sheet = nil }
                }
            }.padding(.horizontal, bounded(h.padding, 12, 80))
        }.frame(minHeight: max(44, h.extent)).background(h.background ?? .clear)
            .panelSeparator(h.separator, bottom: h.position == .bottom)
        return VStack(spacing: 0) {
            if h.position != .bottom { bar }
            content(panel.source, panel.id).id(panel.id).frame(maxWidth: .infinity, maxHeight: .infinity)
            if h.position == .bottom { bar }
        }
        .modifier(
            PanelSurface(
                group: group, appearance: effectiveAppearance, style: style, theme: theme, focused: true,
                dragging: false, motion: motion)
        )
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
    }
}
