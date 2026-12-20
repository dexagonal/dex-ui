import SwiftUI

/// The host supplies views backed by its own model. Compact and pair modes never replace the dock tree.
public struct PanelWorkspace<Content: View>: View {
    @ObservedObject var store: PanelStore
    let theme: PanelTheme
    let labels: PanelLabels
    let settings: (() -> Void)?
    let content: (String) -> Content
    @State var pair: String?
    @State var pairAnchor: String?
    @FocusState var keyboardPane: String?
    @State var sheet: Panel?
    @State var ratio = 0.54
    @State var single = false
    @State var token = UUID().uuidString
    @State var geometry: Projection?
    @State var workspaceSize = CGSize.zero
    @State var tabWidths: [String: CGFloat] = [:]
    @State var tabFrames: [String: CGRect] = [:]
    @State var switchFrames: [String: CGRect] = [:]
    @GestureState var titleDrag: TitleDrag?

    public init(
        store: PanelStore, theme: PanelTheme = .init(), labels: PanelLabels = .init(),
        settings: (() -> Void)? = nil, @ViewBuilder content: @escaping (String) -> Content
    ) {
        self.store = store
        self.theme = theme
        self.labels = labels
        self.settings = settings
        self.content = content
    }

    private struct Constraints: Equatable {
        let size: CGSize
        let revision: Int
        let gap: CGFloat
    }

    public var body: some View {
        GeometryReader { proxy in
            let wide = proxy.size.width >= 730 && proxy.size.height >= 410
            let docked = wide && !single && pair == nil && geometry?.compact == false
            VStack(spacing: 0) {
                if docked, let geometry {
                    dock(geometry)
                } else {
                    compact(proxy.size)
                    switcher
                }
            }
            .coordinateSpace(name: token)
            .overlay { if let titleDrag { dragOverlay(titleDrag) } }
            .background(theme.canvas)
            .foregroundStyle(theme.foreground)
            .tint(theme.accent)
            .onChange(
                of: Constraints(size: proxy.size, revision: store.revision, gap: theme.gap), initial: true
            ) {
                workspaceSize = proxy.size
                geometry = wide ? store.project(proxy.size, gap: theme.gap) : nil
                if pair != store.focus { pairAnchor = store.focus }
            }
            .sheet(item: $sheet) { panel in
                VStack(spacing: 0) {
                    HStack {
                        Label(panel.title, systemImage: panel.icon).font(.headline)
                        Spacer()
                        Button(labels.done) { sheet = nil }
                    }.padding()
                    content(panel.id).frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .background(theme.surface)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
            }
        }
        .background(shortcuts)
    }

    func comparisonPrimary(_ size: CGSize) -> String? {
        guard size.width >= 600, size.height >= 300, let pair,
            let id = store.focus == pair ? pairAnchor : store.focus,
            id != pair, let first = store.panel(id), let other = store.panel(pair),
            first.policy.minWidth + other.policy.minWidth + theme.gap <= size.width
        else { return nil }
        return id
    }

    private func compact(_ size: CGSize) -> some View {
        let primary = comparisonPrimary(size)
        let current = primary ?? store.focus
        let canPair = size.width >= 600 && size.height >= 300
        let minimum = store.panel(current)?.policy.minWidth ?? 168
        let otherMin = pair.flatMap { store.panel($0)?.policy.minWidth } ?? 168
        let span = max(1, size.width - theme.gap)
        return HStack(spacing: 0) {
            if primary != nil, let pair {
                let left = min(max(CGFloat(ratio) * span, minimum), span - otherMin)
                card([current], active: current, compact: true, canPair: true).frame(width: left)
                PanelDivider(
                    horizontal: true, extent: theme.gap, offset: left, span: span,
                    low: minimum, high: span - otherMin,
                    enabled: store.panel(current)?.policy.resize == true
                        && store.panel(pair)?.policy.resize == true,
                    label: labels.adjust, theme: theme
                ) { ratio = $0 }
                card([pair], active: pair, compact: true, canPair: true)
            } else {
                card([current], active: current, compact: true, canPair: canPair)
            }
        }
    }

    private func dock(_ layout: Projection) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(layout.groups, id: \.active) { group in
                let r = group.rect
                card(group.tabs, active: group.active, compact: false, canPair: true)
                    .frame(width: r.w, height: r.h)
                    .overlay(alignment: .bottomTrailing) {
                        if group.floating, store.panel(group.active)?.policy.resize == true {
                            resizeCorner(group.active)
                        }
                    }
                    .shadow(radius: group.floating ? 9 : 0)
                    .offset(x: r.x, y: r.y)
                    .zIndex(group.floating ? 3 : 0)
            }
            ForEach(layout.dividers, id: \.path) { d in
                let x = d.axis == "x"
                PanelDivider(
                    horizontal: x, extent: theme.gap, offset: d.offset, span: d.span,
                    low: d.low, high: d.high, enabled: d.enabled, label: labels.adjust, theme: theme,
                    guides: d.guides(in: layout.dividers)
                ) {
                    store.resize(d.path, ratio: $0)
                }
                .frame(width: d.rect.w, height: d.rect.h)
                .offset(x: d.rect.x, y: d.rect.y).zIndex(1)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
