import SwiftUI

/// Own one store per workspace and keep application data in the host, keyed by panel ID.
@MainActor
public final class PanelStore: ObservableObject {
    public let panels: [Panel]
    public var onCommit: ((Data) -> Void)?
    @Published public private(set) var focus: String
    @Published public private(set) var order: [String]
    @Published public private(set) var revision: Int = 0
    @Published public private(set) var lastError: PanelError?
    private let catalog: Any
    private var document: [String:Any]
    private var history: [([String:Any],[String])] = []
    public var canUndo: Bool { !history.isEmpty }

    public init(panels: [Panel], layout: Data) throws {
        self.panels = panels
        let c = try Core.catalog(panels)
        catalog = c
        guard let input = try JSONSerialization.jsonObject(with: layout) as? [String:Any] else {
            throw PanelError.invalidDocument
        }
        let original = input["layout"] as? [String:Any] ?? input
        let result = try Core.send(["layout":original, "catalog":c])
        guard var doc = result["layout"] as? [String:Any], let selected = doc["focus"] as? String,
              let windows = doc["windows"] as? [[String:Any]] else { throw PanelError.invalidDocument }
        // iOS uses one scene per store. Reclaim imported satellite windows here.
        for window in windows.dropFirst() {
            guard let id = window["id"] as? String,
                  let next = try Core.send(["layout":doc, "catalog":c,
                    "command":["type":"recover","window":id]])["layout"] as? [String:Any]
            else { throw PanelError.invalidDocument }
            doc = next
        }
        document = doc
        focus = selected
        let defaults = panels.map(\.id)
        let saved = input["order"] as? [String] ?? []
        order = saved.sorted() == defaults.sorted() ? saved : defaults
    }

    public func snapshot() throws -> Data {
        try JSONSerialization.data(withJSONObject: ["layout": document, "order":order])
    }

    public func layout() throws -> Data { try JSONSerialization.data(withJSONObject:document) }

    public func panel(_ id: String) -> Panel? { panels.first { $0.id == id } }

    public func select(_ id: String) { send(["type":"focus","id":id], remember:false) }

    public func move(_ id: String, to target: String, edge: PanelEdge, drag: Bool = false) {
        send(["type":"place","window":"main","id":id,"target":target,"zone":edge.rawValue,"drag":drag])
    }

    public func reorder(_ id: String, before target: String, drag: Bool = false) {
        guard let p = panel(id), p.policy.move, !drag || p.policy.drag,
              let i = order.firstIndex(of:id), let j = order.firstIndex(of:target), i != j
        else { return }
        remember()
        order.remove(at:i)
        order.insert(id,at:i < j ? j - 1 : j)
        commit()
    }

    public func step(_ id: String, by amount: Int) {
        guard let i = order.firstIndex(of:id), order.indices.contains(i+amount),
              panel(id)?.policy.move == true else { return }
        remember()
        order.swapAt(i,i+amount)
        commit()
    }

    public func undo() {
        guard let last = history.popLast() else { return }
        document = last.0
        order = last.1
        commit()
    }

    func project(_ size: CGSize, gap: CGFloat) -> Projection? {
        try? Core.project(document, catalog:catalog, size:size, gap:gap)
    }

    func resize(_ path: String, ratio: CGFloat) {
        send(["type":"resize","window":"main","path":path,"ratio":ratio])
    }

    private func send(_ command:[String:Any], remember edit:Bool = true) {
        do {
            let result = try Core.send(["layout":document, "catalog":catalog, "command":command])
            guard let next = result["layout"] as? [String:Any] else { throw PanelError.invalidDocument }
            if edit { remember() }
            document = next
            commit()
        } catch { lastError = error as? PanelError ?? .invalidDocument }
    }

    private func remember() {
        history.append((document, order))
        if history.count > 32 { history.removeFirst() }
    }

    private func commit() {
        focus = document["focus"] as? String ?? focus
        lastError = nil
        revision += 1
        if let data = try? snapshot() { onCommit?(data) }
    }
}
