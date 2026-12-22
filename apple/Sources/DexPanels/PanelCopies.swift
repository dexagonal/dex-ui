import Foundation

extension PanelStore {
    func allows(_ action: PanelAction, for id: String) -> Bool {
        switch action {
        case .splitRight, .splitBelow: panel(id)?.policy.split == true && floating(id) == nil
        case .clone: panel(id)?.policy.clone == true && floating(id) == nil
        case .closeCopy: source(id) != id
        default: true
        }
    }

    @discardableResult
    public func split(_ id: String, axis: PanelAxis) -> String? {
        send(["type": "split", "id": id, "axis": axis.rawValue])
        return lastError == nil ? focus : nil
    }

    @discardableResult
    public func clone(_ id: String) -> String? {
        send(["type": "clone", "id": id])
        return lastError == nil ? focus : nil
    }

    public func closeCopy(_ id: String) { send(["type": "closeCopy", "id": id]) }

    static func views(_ registered: [Panel], in document: [String: Any]) -> [Panel] {
        guard let copies = document["copies"] as? [String: [String: String]] else { return registered }
        let byID = Dictionary(uniqueKeysWithValues: registered.map { ($0.id, $0) })
        return registered + copies.keys.sorted().compactMap { id in
            guard let source = copies[id]?["source"], let base = byID[source] else { return nil }
            return Panel(copy: id, of: base)
        }
    }
}
