// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "DexPanels",
    platforms: [.iOS(.v17)],
    products: [.library(name: "DexPanels", targets: ["DexPanels"])],
    targets: [
        .binaryTarget(name: "DexPanelsCore", path: "Artifacts/DexPanelsCore.xcframework"),
        .target(name: "DexPanels", dependencies: ["DexPanelsCore"], resources: [.process("Shaders")]),
        .testTarget(name: "DexPanelsTests", dependencies: ["DexPanels"])
    ]
)
