import SwiftUI

extension PanelWorkspace {
    func card(_ tabs:[String],active:String,compact:Bool,canPair:Bool) -> some View {
        VStack(spacing:0) {
            HStack(spacing:0) {
                ScrollView(.horizontal,showsIndicators:false) {
                    HStack(spacing:6) {
                        ForEach(tabs,id:\.self) { id in
                            if let panel = store.panel(id) {
                                handle(panel,active:id == active,compact:compact)
                            }
                        }
                    }
                }
                if store.canUndo && compact {
                    Button(action:store.undo) { Image(systemName:"arrow.uturn.backward").frame(width:44,height:44) }
                        .accessibilityLabel(labels.undo)
                }
                Menu {
                    actions(active,canPair:canPair)
                } label: { Image(systemName:"ellipsis.circle").frame(width:44,height:44) }
                .accessibilityLabel(labels.actions)
                .accessibilityIdentifier("actions-"+active)
            }.padding(.leading,12).background(theme.surface)
            Divider()
            content(active).id(active).frame(maxWidth:.infinity,maxHeight:.infinity)
        }.background(theme.surface).clipShape(RoundedRectangle(cornerRadius:theme.radius))
    }

    @ViewBuilder
    func handle(_ panel:Panel,active:Bool,compact:Bool) -> some View {
        let label = Button {
            if !compact { store.select(panel.id) }
        } label: {
            Label(panel.title,systemImage:panel.icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(active ? theme.accent : theme.muted)
                .frame(minHeight:44)
        }.accessibilityAddTraits(active ? .isSelected : [])
        if panel.policy.drag && panel.policy.move {
            label.draggable(token + panel.id)
                .dropDestination(for:String.self) { values, _ in
                    guard let id = localID(values.first), id != panel.id else { return false }
                    store.move(id,to:panel.id,edge:.before,drag:true)
                    return store.lastError == nil
                }
        } else { label }
    }

    func localID(_ text:String?) -> String? {
        guard let text, text.hasPrefix(token) else {return nil}
        let id = String(text.dropFirst(token.count))
        return store.panel(id)?.id
    }

    var switcher: some View {
        let visible = store.order.count > 5 ? Array(store.order.prefix(4)) : store.order
        return HStack(spacing:0) {
            ForEach(visible,id:\.self) { id in
                if let p = store.panel(id) {
                    switchButton(p).dropDestination(for:String.self) { values,_ in
                        guard let source = localID(values.first), source != id else {return false}
                        store.reorder(source,before:id,drag:true)
                        return true
                    }
                }
            }
            if store.order.count > 5 {
                Menu {
                    ForEach(store.order.dropFirst(4),id:\.self) { id in
                        Button(store.panel(id)?.title ?? id) { store.select(id) }
                    }
                } label: { Label(labels.more,systemImage:"ellipsis").labelStyle(.iconOnly).frame(minWidth:44,minHeight:44) }
            }
        }.padding(.vertical,5).background(theme.surface).overlay(alignment:.top){Divider()}
    }

    @ViewBuilder
    private func switchButton(_ panel:Panel) -> some View {
        let selected = panel.id == store.focus
        let b = Button {
            store.select(panel.id)
        } label: {
            VStack(spacing:4) {
                Image(systemName:panel.icon).font(.system(size:18,weight:.medium))
                Text(panel.title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.75)
            }.frame(maxWidth:.infinity,minHeight:49)
             .foregroundStyle(selected ? theme.accent : theme.muted)
             .background(selected ? theme.accent.opacity(0.10) : .clear,in:.rect(cornerRadius:theme.radius))
        }.accessibilityIdentifier("switch-"+panel.id).accessibilityAddTraits(selected ? .isSelected : [])
        if panel.policy.move && panel.policy.drag { b.draggable(token+panel.id) } else { b }
    }
}
