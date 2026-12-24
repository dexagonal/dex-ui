import DexPanelsCore
import Foundation

public enum PanelError: Error, Equatable {
    case invalidDocument
    case rejected(String)
}

struct Projection: Decodable, Equatable {
    struct Frame: Decodable, Equatable {
        let x, y, w, h: CGFloat
    }
    struct Group: Decodable, Equatable {
        let rect: Frame
        let tabs: [String]
        let active: String
        let floating: Bool
        var collapsed: String?
        var collapsible: Bool?
        var overlay: Frame?
    }
    struct Divider: Decodable, Equatable {
        let rect: Frame
        let axis, path: String
        let low, high, span, offset: CGFloat
        let enabled: Bool
        let link: String?
        var toggle: String?
        private var position: CGFloat { axis == "x" ? rect.x : rect.y }

        func guides(in peers: [Divider]) -> [CGFloat] {
            peers.compactMap { peer in
                guard axis == peer.axis, !path.hasPrefix(peer.path), !peer.path.hasPrefix(path),
                    link == nil || link != peer.link
                else { return nil }
                return peer.position - position + offset
            }
        }
    }
    let compact: Bool
    let groups: [Group]
    let dividers: [Divider]

    var paneOrder: [String] {
        groups.filter { !$0.floating }.map(\.active) + groups.filter(\.floating).map(\.active).sorted()
    }
}

enum Core {
    static func send(_ request: [String: Any]) throws -> [String: Any] {
        let data = try JSONSerialization.data(withJSONObject: request)
        guard let response = String(decoding: data, as: UTF8.self).withCString({ dex_panels_call($0) })
        else { throw PanelError.invalidDocument }
        defer { dex_panels_free(response) }
        let bytes = Data(bytes: response, count: strlen(response))
        guard let reply = try JSONSerialization.jsonObject(with: bytes) as? [String: Any]
        else { throw PanelError.invalidDocument }
        if let message = reply["error"] as? String { throw PanelError.rejected(message) }
        return reply
    }

    static func catalog(_ panels: [Panel]) throws -> Any {
        guard Set(panels.map(\.id)).count == panels.count else { throw PanelError.invalidDocument }
        let map = Dictionary(uniqueKeysWithValues: panels.map { ($0.id, $0.policy) })
        return try JSONSerialization.jsonObject(with: JSONEncoder().encode(map))
    }

    static func project(_ layout: [String: Any], catalog: Any, size: CGSize, gap: CGFloat) throws -> Projection
    {
        let result = try send([
            "layout": layout, "catalog": catalog,
            "viewport": ["width": size.width, "height": size.height, "gap": gap],
        ])
        guard let value = result["projection"] else { throw PanelError.invalidDocument }
        return try JSONDecoder().decode(Projection.self, from: JSONSerialization.data(withJSONObject: value))
    }
}
