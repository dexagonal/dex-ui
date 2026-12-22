import SwiftUI

/// Corner radii start at the upper left and go clockwise. Polygon points are in unit coordinates.
public enum PanelShape: Shape, Equatable {
    case theme, square
    case round(CGFloat)
    case continuous(CGFloat)
    case chamfer(CGFloat)
    case corners([CGFloat], continuous: Bool = false)
    case cut([CGFloat])
    case polygon([CGPoint])

    func resolved(_ radius: CGFloat) -> PanelShape { self == .theme ? .continuous(radius) : self }

    public func path(in r: CGRect) -> Path {
        guard r.width > 0, r.height > 0 else { return Path() }
        let maximum = min(r.width, r.height) / 2
        let radius: (CGFloat) -> CGFloat = { bounded($0, 0, maximum) }
        switch self {
        case .square: return Path(r)
        case .theme: return RoundedRectangle(cornerRadius: 12, style: .continuous).path(in: r)
        case .round(let value):
            return RoundedRectangle(cornerRadius: radius(value), style: .circular).path(in: r)
        case .continuous(let value):
            return RoundedRectangle(cornerRadius: radius(value), style: .continuous).path(in: r)
        case .chamfer(let value): return PanelShape.cut(Array(repeating: value, count: 4)).path(in: r)
        case .corners(let values, let continuous):
            guard values.count == 4 else { return Path(r) }
            let c = values.map(radius)
            return UnevenRoundedRectangle(
                topLeadingRadius: c[0], bottomLeadingRadius: c[3],
                bottomTrailingRadius: c[2], topTrailingRadius: c[1],
                style: continuous ? .continuous : .circular
            ).path(in: r)
        case .cut(let values):
            guard values.count == 4 else { return Path(r) }
            let c = values.map(radius)
            return closed([
                CGPoint(x: r.minX, y: r.minY + c[0]), CGPoint(x: r.minX + c[0], y: r.minY),
                CGPoint(x: r.maxX - c[1], y: r.minY), CGPoint(x: r.maxX, y: r.minY + c[1]),
                CGPoint(x: r.maxX, y: r.maxY - c[2]), CGPoint(x: r.maxX - c[2], y: r.maxY),
                CGPoint(x: r.minX + c[3], y: r.maxY), CGPoint(x: r.minX, y: r.maxY - c[3]),
            ])
        case .polygon(let points):
            guard (3...256).contains(points.count),
                points.allSatisfy({ (0...1).contains($0.x) && (0...1).contains($0.y) })
            else { return Path(r) }
            return closed(points.map { CGPoint(x: r.minX + $0.x * r.width, y: r.minY + $0.y * r.height) })
        }
    }
    private func closed(_ points: [CGPoint]) -> Path {
        Path { p in
            p.addLines(points)
            p.closeSubpath()
        }
    }
}
