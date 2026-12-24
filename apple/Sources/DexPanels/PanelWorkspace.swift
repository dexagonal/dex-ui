import SwiftUI

/// The host supplies views backed by its own model. Compact and pair modes never replace the dock tree.
public struct PanelWorkspace<Content: View>: View {
    @ObservedObject var store: PanelStore
    let theme: PanelTheme
    let appearance: PanelAppearance
    @Environment(\.accessibilityReduceMotion) var reduceMotion
    @Environment(\.accessibilityReduceTransparency) var reduceTransparency
    @State private var powerSaving = ProcessInfo.processInfo.isLowPowerModeEnabled
    var motion: Bool {
        !(powerSaving || reduceMotion || appearance.reducedMotion || appearance.lowPower)
    }
    var transparency: Bool { !(reduceTransparency || appearance.reducedTransparency) }
    var effectiveAppearance: PanelAppearance {
        var a = appearance
        a.reducedTransparency = !transparency
        return a
    }
    let labels: PanelLabels
    let settings: (() -> Void)?
    let content: (String, String) -> Content
    @State var pair: String?
    @State var preview: String?
    @State var keepPreview = false
    @State var hoverTask: Task<Void, Never>?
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
        appearance: PanelAppearance = .init(), settings: (() -> Void)? = nil,
        @ViewBuilder content: @escaping (String) -> Content
    ) {
        self.init(store: store, theme: theme, labels: labels, appearance: appearance, settings: settings) {
            source, _ in content(source)
        }
    }

    /// The first argument selects the registered panel, the second identifies one view.
    public init(
        store: PanelStore, theme: PanelTheme = .init(), labels: PanelLabels = .init(),
        appearance: PanelAppearance = .init(), settings: (() -> Void)? = nil,
        @ViewBuilder content: @escaping (String, String) -> Content
    ) {
        self.store = store
        self.theme = theme
        self.appearance = appearance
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
            .backgroundPreferenceValue(PanelOutlines.self) { outlines in
                if let layer = appearance.background {
                    let background = WorkspaceBackground(
                        layer: layer, motion: motion && transparency, transparency: transparency)
                    if appearance.clipBackgroundToPanels {
                        GeometryReader { bounds in
                            background.clipShape(
                                PanelOutlines.mask(outlines, in: bounds), style: FillStyle(eoFill: true))
                        }
                    } else {
                        background
                    }
                }
            }
            .transformPreference(PanelOutlines.self) { $0 = [] }
            .background(theme.canvas)
            .onReceive(NotificationCenter.default.publisher(for: .NSProcessInfoPowerStateDidChange)) {
                _ in
                powerSaving = ProcessInfo.processInfo.isLowPowerModeEnabled
            }
            .foregroundStyle(theme.foreground)
            .tint(theme.accent)
            .onChange(
                of: Constraints(size: proxy.size, revision: store.revision, gap: theme.gap), initial: true
            ) {
                if geometry != nil { dismissPreview() }
                workspaceSize = proxy.size
                geometry = wide ? store.project(proxy.size, gap: theme.gap) : nil
                if let pair, store.panel(pair) == nil { self.pair = nil }
                if let sheet, store.panel(sheet.id) == nil { self.sheet = nil }
                if pair != store.focus { pairAnchor = store.focus }
            }
            .onDisappear { dismissPreview() }
            .sheet(item: $sheet) { panel in
                sheetContent(panel)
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
                    label: labels.adjust, theme: theme, appearance: appearance, active: current
                ) { ratio = $0 }
                card([pair], active: pair, compact: true, canPair: true)
            } else {
                card([current], active: current, compact: true, canPair: canPair)
            }
        }
    }

    private func dock(_ layout: Projection) -> some View {
        ZStack(alignment: .topLeading) {
            if preview != nil {
                Color.clear.contentShape(Rectangle()).onTapGesture { dismissPreview() }
                    .accessibilityHidden(true).zIndex(4)
            }
            ForEach(layout.groups, id: \.active) { group in
                dockedGroup(group)
            }
            ForEach(layout.dividers, id: \.path) { d in
                let x = d.axis == "x"
                PanelDivider(
                    horizontal: x, extent: theme.gap, offset: d.offset, span: d.span,
                    low: d.low, high: d.high, enabled: d.enabled, label: labels.adjust, theme: theme,
                    appearance: appearance, active: store.focus, guides: d.guides(in: layout.dividers),
                    toggle: d.toggle.map { id in { toggleGroup(id) } }
                ) {
                    store.resize(d.path, ratio: $0)
                }
                .frame(width: d.rect.w, height: d.rect.h)
                .accessibilityIdentifier("divider-" + d.path)
                .offset(x: d.rect.x, y: d.rect.y).zIndex(1)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
