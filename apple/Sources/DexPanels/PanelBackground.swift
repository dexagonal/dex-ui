import SwiftUI

public struct PanelBackgroundContext {
    public let size: CGSize
    public let motion: Bool
    public let transparency: Bool
    public let seconds: Float
}

public struct PanelBackground {
    let fps: Int
    let render: @MainActor (PanelBackgroundContext) -> AnyView
    /// A single layer behind all panels. Zero frames per second skips the timeline.
    public init<Content: View>(
        fps: Int = 0, @ViewBuilder content: @escaping @MainActor (PanelBackgroundContext) -> Content
    ) {
        self.fps = min(60, max(0, fps))
        self.render = { AnyView(content($0)) }
    }
    public static var aurora: Self {
        Self(fps: 24) { context in
            if context.motion && context.transparency {
                Rectangle().fill(.white).colorEffect(
                    ShaderLibrary.bundle(.module).dexAurora(
                        .float2(context.size), .float(context.seconds)))
            } else {
                LinearGradient(
                    colors: [.indigo, .purple, .teal], startPoint: .topLeading, endPoint: .bottomTrailing)
            }
        }
    }
}

// Resolve anchors after SwiftUI has sized the panels. The tablet dock, phone
// switcher and side-by-side comparison can all use the same background.
struct PanelOutlines: PreferenceKey {
    struct Outline {
        let frame: Anchor<CGRect>
        let shape: PanelShape
    }

    static var defaultValue: [Outline] { [] }
    static func reduce(value: inout [Outline], nextValue: () -> [Outline]) {
        value.append(contentsOf: nextValue())
    }

    static func mask(_ outlines: [Outline], in proxy: GeometryProxy) -> Path {
        var path = Path()
        for outline in outlines {
            path.addPath(outline.shape.path(in: proxy[outline.frame]))
        }
        return path
    }
}

struct WorkspaceBackground: View {
    let layer: PanelBackground
    let motion: Bool
    let transparency: Bool
    @Environment(\.scenePhase) private var phase
    @State private var epoch = Date()
    var body: some View {
        GeometryReader { proxy in
            if motion && phase == .active && layer.fps > 0 {
                TimelineView(.animation(minimumInterval: 1 / Double(layer.fps))) { frame in
                    layer.render(
                        .init(
                            size: proxy.size, motion: true, transparency: transparency,
                            seconds: Float(frame.date.timeIntervalSince(epoch))))
                }
            } else {
                layer.render(
                    .init(
                        size: proxy.size, motion: motion && phase == .active, transparency: transparency,
                        seconds: 0))
            }
        }.clipped().allowsHitTesting(false).accessibilityHidden(true)
    }
}
