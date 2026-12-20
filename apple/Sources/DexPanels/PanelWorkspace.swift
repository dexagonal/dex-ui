import SwiftUI

/// The host supplies views backed by its own model. Compact and pair modes never replace the dock tree.
public struct PanelWorkspace<Content: View>: View {
    @ObservedObject var store: PanelStore
    let theme: PanelTheme
    let labels: PanelLabels
    let content: (String) -> Content
    @State var pair: String?
    @State var sheet: Panel?
    @State var ratio = 0.54
    @State var single = false
    @State var token = UUID().uuidString
    @State private var geometry: Projection?

    public init(store: PanelStore, theme: PanelTheme = .init(), labels: PanelLabels = .init(),
                @ViewBuilder content: @escaping (String) -> Content) {
        self.store = store
        self.theme = theme
        self.labels = labels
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
            .background(theme.canvas)
            .foregroundStyle(theme.foreground)
            .tint(theme.accent)
            .onChange(of: Constraints(size:proxy.size,revision:store.revision,gap:theme.gap), initial: true) {
                geometry = wide ? store.project(proxy.size, gap: theme.gap) : nil
                if pair == store.focus { pair = nil }
            }
            .sheet(item: $sheet) { panel in
                VStack(spacing: 0) {
                    HStack {
                        Label(panel.title, systemImage: panel.icon).font(.headline)
                        Spacer()
                        Button(labels.done) { sheet = nil }
                    }.padding()
                    content(panel.id).frame(maxWidth:.infinity,maxHeight:.infinity)
                }
                .background(theme.surface)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
            }
        }
        .background(shortcuts)
    }

    private var shortcuts: some View {
        HStack {
            Button(labels.undo) { store.undo() }.keyboardShortcut("z", modifiers: [.option,.shift])
            ForEach([-1,1],id:\.self) { step in
                Button(step > 0 ? labels.later : labels.earlier) {
                    let i = store.order.firstIndex(of:store.focus) ?? 0
                    store.select(store.order[(i + step + store.order.count) % store.order.count])
                }.keyboardShortcut(step > 0 ? .rightArrow : .leftArrow, modifiers: [.option,.shift])
            }
        }.frame(width:0,height:0).clipped().opacity(0).accessibilityHidden(true)
    }

    private func compact(_ size: CGSize) -> some View {
        let current = store.focus
        let canPair = size.width >= 600 && size.height >= 300
        let minimum = store.panel(current)?.policy.minWidth ?? 168
        let otherMin = pair.flatMap { store.panel($0)?.policy.minWidth } ?? 168
        let span = max(1,size.width-theme.gap)
        return HStack(spacing: 0) {
            if canPair, let pair, pair != current, minimum + otherMin <= span {
                let left = min(max(CGFloat(ratio) * span,minimum),span-otherMin)
                card([current],active:current,compact:true,canPair:true).frame(width:left)
                PanelDivider(horizontal:true,extent:theme.gap,offset:left,span:span,
                             low:minimum,high:span-otherMin,
                             enabled:store.panel(current)?.policy.resize == true && store.panel(pair)?.policy.resize == true,
                             label:labels.adjust,theme:theme) { ratio = $0 }
                card([pair],active:pair,compact:true,canPair:true)
            } else {
                card([current],active:current,compact:true,canPair:canPair)
            }
        }
    }

    private func dock(_ layout: Projection) -> some View {
        ZStack(alignment:.topLeading) {
            ForEach(layout.groups,id:\.active) { group in
                let r = group.rect
                card(group.tabs,active:group.active,compact:false,canPair:true)
                    .frame(width:r.w,height:r.h)
                    .shadow(radius:group.floating ? 9 : 0)
                    .offset(x:r.x,y:r.y)
                    .zIndex(group.floating ? 3 : 0)
            }
            ForEach(layout.dividers,id:\.path) { d in
                let x = d.axis == "x"
                PanelDivider(horizontal:x,extent:theme.gap,offset:d.offset,span:d.span,
                             low:d.low,high:d.high,enabled:d.enabled,label:labels.adjust,theme:theme) {
                    store.resize(d.path,ratio:$0)
                }
                .frame(width:d.rect.w,height:d.rect.h)
                .offset(x:d.rect.x,y:d.rect.y).zIndex(1)
            }
        }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.topLeading)
    }
}
