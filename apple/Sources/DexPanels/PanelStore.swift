import SwiftUI

/// Own one store per workspace and keep application data in the host, keyed by panel ID.
@MainActor
public final class PanelStore: ObservableObject {
    @Published public private(set) var panels: [Panel]
    @Published public private(set) var bindings = PanelBindings()
    public var onPreferences: ((PanelBindings, [String: PanelPolicy]) -> Void)?
    public var onCommit: ((Data) -> Void)?
    @Published public private(set) var focus: String
    @Published public private(set) var order: [String]
    @Published public private(set) var revision: Int = 0
    @Published public private(set) var lastError: PanelError?
    private var catalog: Any
    private var document: [String: Any]
    private var history: [([String: Any], [String])] = []
    private var future: [([String: Any], [String])] = []
    public var canRedo: Bool { !future.isEmpty }
    public var canUndo: Bool { !history.isEmpty }

    public init(panels: [Panel], layout: Data) throws {
        guard panels.allSatisfy({ $0.id == $0.source }) else { throw PanelError.invalidDocument }
        let c = try Core.catalog(panels)
        catalog = c
        guard let input = try JSONSerialization.jsonObject(with: layout) as? [String: Any] else {
            throw PanelError.invalidDocument
        }
        let original = input["layout"] as? [String: Any] ?? input
        let result = try Core.send(["layout": original, "catalog": c, "importing": true])
        guard var doc = result["layout"] as? [String: Any], let selected = doc["focus"] as? String,
            let windows = doc["windows"] as? [[String: Any]]
        else { throw PanelError.invalidDocument }
        // iOS uses one scene per store. Reclaim imported satellite windows here.
        for window in windows.dropFirst() {
            guard let id = window["id"] as? String,
                let next = try Core.send([
                    "layout": doc, "catalog": c,
                    "command": ["type": "recover", "window": id],
                ])["layout"] as? [String: Any]
            else { throw PanelError.invalidDocument }
            doc = next
        }
        document = doc
        focus = selected
        let views = Self.views(panels, in: doc)
        self.panels = views
        let defaults = views.map(\.id)
        let saved = input["order"] as? [String] ?? []
        order = saved.sorted() == defaults.sorted() ? saved : defaults
    }

    public func snapshot() throws -> Data {
        try JSONSerialization.data(withJSONObject: ["layout": document, "order": order])
    }

    public func layout() throws -> Data { try JSONSerialization.data(withJSONObject: document) }

    public func panel(_ id: String) -> Panel? { panels.first { $0.id == id } }

    public func source(_ id: String) -> String { panel(id)?.source ?? id }

    public var registered: [Panel] { panels.filter { $0.id == $0.source } }

    public var policies: [String: PanelPolicy] {
        Dictionary(uniqueKeysWithValues: registered.map { ($0.id, $0.policy) })
    }

    /// Policies are set by the application, never loaded from untrusted layout JSON.
    public func configure(_ rules: [String: PanelPolicy]) throws {
        guard rules.keys.allSatisfy({ panel($0)?.source == $0 }) else { throw PanelError.invalidDocument }
        let views = registered.map {
            Panel($0.id, title: $0.title, icon: $0.icon, policy: rules[$0.id] ?? $0.policy)
        }
        let next = try Core.catalog(views)
        _ = try Core.send(["layout": document, "catalog": next])
        panels = Self.views(views, in: document)
        catalog = next
        history.removeAll()
        future.removeAll()
        lastError = nil
        revision += 1
        onPreferences?(bindings, policies)
    }

    public func bind(_ keys: PanelBindings) throws {
        guard keys.valid else { throw PanelError.invalidDocument }
        bindings = keys
        onPreferences?(keys, policies)
    }

    public func select(_ id: String) { send(["type": "focus", "id": id], remember: false) }

    public func move(_ id: String, to target: String, edge: PanelEdge, drag: Bool = false) {
        send([
            "type": "place", "window": "main", "id": id, "target": target, "zone": edge.rawValue, "drag": drag,
        ])
    }

    public func reorder(_ id: String, before target: String, drag: Bool = false) {
        guard let p = panel(id), p.policy.move, !drag || p.policy.drag,
            let i = order.firstIndex(of: id), let j = order.firstIndex(of: target), i != j
        else { return }
        reorder(id, to: i < j ? j - 1 : j, drag: drag)
    }

    public func reorder(_ id: String, to index: Int, drag: Bool = false) {
        guard let p = panel(id), p.policy.move, !drag || p.policy.drag,
            let old = order.firstIndex(of: id), order.indices.contains(index), old != index
        else { return }
        remember()
        order.remove(at: old)
        order.insert(id, at: index)
        commit()
    }

    public func step(_ id: String, by amount: Int) {
        guard let i = order.firstIndex(of: id), order.indices.contains(i + amount),
            panel(id)?.policy.move == true
        else { return }
        reorder(id, to: i + amount)
    }

    public func undo() {
        guard let last = history.popLast() else { return }
        future.append((document, order))
        document = last.0
        order = last.1
        syncViews()
        commit()
    }

    public func redo() {
        guard let next = future.popLast() else { return }
        history.append((document, order))
        document = next.0
        order = next.1
        syncViews()
        commit()
    }

    public func restore(_ data: Data) throws {
        guard let input = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw PanelError.invalidDocument
        }
        let replacement = input["layout"] as? [String: Any] ?? input
        guard let windows = replacement["windows"] as? [Any], windows.count == 1 else {
            throw PanelError.invalidDocument
        }
        let expected = Self.views(registered, in: replacement).map(\.id)
        let nextOrder = input["order"] as? [String] ?? expected
        guard nextOrder.sorted() == expected.sorted(),
            !order.enumerated().contains(where: {
                panel($0.element)?.policy.move == false && nextOrder.firstIndex(of: $0.element) != $0.offset
            })
        else { throw PanelError.invalidDocument }
        send(["type": "restore", "layout": replacement], replacingOrder: nextOrder)
        if let lastError { throw lastError }
    }

    public func float(_ id: String, frame: CGRect = CGRect(x: 0.16, y: 0.13, width: 0.56, height: 0.58)) {
        send(["type": "float", "id": id, "frame": coordinates(frame)])
    }

    public func dock(_ id: String) {
        send(["type": "place", "window": "main", "id": id, "zone": "stack"])
    }

    public func setFrame(_ id: String, frame: CGRect, drag: Bool = false) {
        send(["type": "frame", "id": id, "frame": coordinates(frame), "drag": drag])
    }

    func floating(_ id: String) -> CGRect? {
        let w = (document["windows"] as? [[String: Any]])?.first
        let floats = w?["floats"] as? [[String: Any]]
        guard let frame = floats?.first(where: { $0["id"] as? String == id })?["frame"] as? [String: NSNumber],
            let x = frame["x"], let y = frame["y"], let width = frame["w"], let height = frame["h"]
        else { return nil }
        return CGRect(x: x.doubleValue, y: y.doubleValue, width: width.doubleValue, height: height.doubleValue)
    }

    private func coordinates(_ r: CGRect) -> [String: CGFloat] {
        ["x": r.origin.x, "y": r.origin.y, "w": r.size.width, "h": r.size.height]
    }

    func project(_ size: CGSize, gap: CGFloat) -> Projection? {
        try? Core.project(document, catalog: catalog, size: size, gap: gap)
    }

    public func resize(_ path: String, ratio: CGFloat) {
        send(["type": "resize", "window": "main", "path": path, "ratio": ratio])
    }

    public func collapse(_ id: String) {
        send(["type": "collapse", "id": id])
    }

    public func expand(_ id: String, select: Bool = false) {
        send(["type": "expand", "id": id, "select": select])
    }

    func send(_ command: [String: Any], remember edit: Bool = true, replacingOrder: [String]? = nil) {
        do {
            let result = try Core.send(["layout": document, "catalog": catalog, "command": command])
            guard let next = result["layout"] as? [String: Any] else { throw PanelError.invalidDocument }
            if edit { remember() }
            if let replacingOrder { order = replacingOrder }
            document = next
            if let type = command["type"] as? String, ["split", "clone", "closeCopy", "restore"].contains(type) {
                syncViews(after: command["id"] as? String)
            }
            commit()
        } catch { lastError = error as? PanelError ?? .invalidDocument }
    }

    private func remember() {
        future.removeAll()
        history.append((document, order))
        if history.count > 32 { history.removeFirst() }
    }

    private func syncViews(after origin: String? = nil) {
        let views = Self.views(registered, in: document)
        guard views.map(\.id) != panels.map(\.id) else { return }
        panels = views
        let ids = Set(views.map(\.id))
        guard Set(order) != ids else { return }
        var next = order.filter { ids.contains($0) }
        let at = origin.flatMap { next.firstIndex(of: $0) }.map { $0 + 1 } ?? next.count
        next.insert(contentsOf: ids.subtracting(next).sorted(), at: at)
        order = next
    }

    private func commit() {
        focus = document["focus"] as? String ?? focus
        lastError = nil
        revision += 1
        if let data = try? snapshot() { onCommit?(data) }
    }
}
