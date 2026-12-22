import SwiftUI

struct TitleDrag {
    let id: String
    let location: CGPoint
    let delta: CGSize
    let revision: Int
    let resize: Bool
    var fromTab = false
}
func dropEdge(_ point: CGPoint, width: CGFloat, height: CGFloat) -> PanelEdge {
    guard width > 0, height > 0 else { return .stack }
    if point.x < width * 0.24 { return .left }
    if point.x > width * 0.76 { return .right }
    if point.y < height * 0.25 { return .top }
    if point.y > height * 0.75 { return .bottom }
    return .stack
}
private struct Drop {
    let rect: CGRect
    var index: Int?
    var frame: CGRect?
    var destination: String?
    var edge: PanelEdge = .stack
}

extension PanelWorkspace {
    @ViewBuilder func freeTitle(_ id: String, enabled: Bool) -> some View {
        let area = Rectangle().fill(Color.clear).frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
        if enabled, let p = store.panel(id), p.policy.move, p.policy.drag {
            area.gesture(motion(id)).accessibilityHidden(true)
        } else {
            area
        }
    }
    func resizeCorner(_ id: String) -> some View {
        Image(systemName: "arrow.down.right").font(.caption).foregroundStyle(theme.accent)
            .frame(width: 44, height: 44).contentShape(Rectangle())
            .gesture(motion(id, resize: true)).accessibilityLabel(labels.resize).accessibilityIdentifier(
                "corner-" + id)
    }

    func motion(_ id: String, resize: Bool = false) -> some Gesture {
        let revision = store.revision
        return DragGesture(minimumDistance: 6, coordinateSpace: .named(token))
            .updating($titleDrag) { value, drag, _ in
                drag = TitleDrag(
                    id: id, location: value.location, delta: value.translation, revision: revision,
                    resize: resize)
            }.onEnded { v in
                let current = TitleDrag(
                    id: id, location: v.location, delta: v.translation, revision: revision, resize: resize)
                commit(current)
            }
    }

    func holdAndDrag(_ id: String) -> some Gesture {
        let revision = store.revision
        let drag = DragGesture(minimumDistance: 4, coordinateSpace: .named(token))
        return LongPressGesture(minimumDuration: 0.32).sequenced(before: drag)
            .updating($titleDrag) { value, state, _ in
                guard case .second(true, let v?) = value else { return }
                state = TitleDrag(
                    id: id, location: v.location, delta: v.translation, revision: revision,
                    resize: false, fromTab: true)
            }.onEnded { value in
                guard case .second(true, let v?) = value else { return }
                commit(
                    TitleDrag(
                        id: id, location: v.location, delta: v.translation, revision: revision,
                        resize: false, fromTab: true))
            }
    }

    private func commit(_ drag: TitleDrag) {
        guard let drop = target(drag) else { return }
        if let index = drop.index {
            store.reorder(drag.id, to: index, drag: true)
        } else if let frame = drop.frame {
            store.setFrame(drag.id, frame: frame, drag: true)
        } else if let other = drop.destination {
            store.move(drag.id, to: other, edge: drop.edge, drag: true)
        }
    }

    private func target(_ drag: TitleDrag) -> Drop? {
        guard drag.revision == store.revision else { return nil }
        guard let geometry, !geometry.compact, !single, pair == nil else {
            guard let item = switchFrames.first(where: { $0.value.contains(drag.location) }),
                let index = store.order.firstIndex(of: item.key)
            else { return nil }
            return Drop(rect: item.value, index: index)
        }
        if !drag.fromTab, let frame = store.floating(drag.id) { return movingFrame(frame, drag: drag) }
        for group in geometry.groups where !group.floating {
            let r = group.rect
            var rect = CGRect(x: r.x, y: r.y, width: r.w, height: r.h)
            guard rect.contains(drag.location) else { continue }
            let style = appearance.resolve(PanelGroup(tabs: group.tabs, active: group.active), id: store.source(group.active))
            guard style.shape.resolved(theme.radius).path(in: rect).contains(drag.location, eoFill: true)
            else { continue }
            for tab in group.tabs where tab != drag.id && style.header.position != .hidden {
                guard let area = tabFrames[tab], area.contains(drag.location) else { continue }
                let after = drag.location.x > area.midX
                let x = after ? area.maxX : area.minX
                return Drop(
                    rect: CGRect(x: x - 1, y: area.minY, width: 2, height: area.height),
                    destination: tab, edge: after ? .after : .before)
            }
            guard
                let other = group.active != drag.id
                    ? group.active : group.tabs.first(where: { $0 != drag.id })
            else { return nil }
            let point = CGPoint(x: drag.location.x - r.x, y: drag.location.y - r.y)
            let edge: PanelEdge =
                style.header.contains(
                    y: point.y - bounded(style.border.width, 0, 16),
                    height: r.h - 2 * bounded(style.border.width, 0, 16))
                ? .stack : dropEdge(point, width: r.w, height: r.h)
            switch edge {
            case .left: rect.size.width *= 0.5
            case .right:
                rect.size.width *= 0.5
                rect.origin.x += rect.width
            case .top: rect.size.height *= 0.5
            case .bottom:
                rect.size.height *= 0.5
                rect.origin.y += rect.height
            default: break
            }
            return Drop(rect: rect, destination: other, edge: edge)
        }
        return nil
    }
    private func movingFrame(_ original: CGRect, drag: TitleDrag) -> Drop? {
        guard let p = store.panel(drag.id)?.policy,
            let r = geometry?.groups.first(where: { $0.active == drag.id })?.rect
        else { return nil }
        let w = max(1, workspaceSize.width)
        let h = max(1, workspaceSize.height)
        var frame = original
        if drag.resize {
            frame.size.width = min(1 - original.minX, max(p.minWidth, r.w + drag.delta.width) / w)
            frame.size.height = min(1 - original.minY, max(p.minHeight, r.h + drag.delta.height) / h)
        } else {
            frame.origin.x = min(1 - original.width, max(0, (r.x + drag.delta.width) / w))
            frame.origin.y = min(1 - original.height, max(0, (r.y + drag.delta.height) / h))
        }
        let rect = CGRect(
            x: frame.minX * w, y: frame.minY * h, width: frame.width * w, height: frame.height * h)
        return Drop(rect: rect, frame: frame)
    }

    func dragOverlay(_ drag: TitleDrag) -> some View {
        let drop = target(drag)
        return ZStack(alignment: .topLeading) {
            if let r = drop?.rect {
                let accent = appearance.dropColor ?? theme.accent
                appearance.part(
                    .dropIndicator, group: .init(tabs: [drag.id], active: drag.id),
                    label: store.panel(drag.id)?.title ?? drag.id
                ) {
                    RoundedRectangle(cornerRadius: bounded(appearance.dropRadius, theme.radius, 128)).fill(
                        accent.opacity(bounded(appearance.dropOpacity, 0.13, 1))
                    )
                    .stroke(accent, lineWidth: 2)
                }.frame(width: r.width, height: r.height).offset(x: r.minX, y: r.minY)
            }
            let title = store.panel(drag.id)?.title ?? drag.id
            let hint = drop?.destination == nil ? "" : " · " + (labels.edges[drop?.edge ?? .stack] ?? "")
            Text(title + hint).font(.subheadline.weight(.semibold))
                .foregroundStyle(.white).padding(10).background(theme.accent, in: .rect(cornerRadius: 10))
                .offset(
                    x: min(max(0, drag.location.x + 12), max(0, workspaceSize.width - 175)),
                    y: max(0, drag.location.y - 55))
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}
