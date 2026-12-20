import AppKit

// Generate the native icons from the same three rectangles used by the desktop toolbar.
// Use the optional --ios argument with an AppIcon.appiconset directory to update the iOS asset.
let mobile = CommandLine.arguments.contains("--ios")
let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let n = size * scale
        if mobile && n != 1024 { continue }
        let image = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: n, pixelsHigh: n, bitsPerSample: 8,
            samplesPerPixel: mobile ? 3 : 4, hasAlpha: !mobile, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0,
            bitsPerPixel: 32)!
        let context = NSGraphicsContext(bitmapImageRep: image)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        let scalar = CGFloat(n) / 1024
        context.cgContext.scaleBy(x: scalar, y: scalar)
        let base =
            mobile
            ? NSBezierPath(rect: NSRect(x: 0, y: 0, width: 1024, height: 1024))
            : NSBezierPath(
                roundedRect: NSRect(x: 92, y: 92, width: 840, height: 840), xRadius: 192, yRadius: 192)
        let shadow = NSShadow()
        shadow.shadowBlurRadius = 24
        shadow.shadowOffset = NSSize(width: 0, height: -12)
        shadow.shadowColor = NSColor.black.withAlphaComponent(0.20)
        NSGraphicsContext.saveGraphicsState()
        shadow.set()
        NSColor.systemIndigo.setFill()
        base.fill()
        NSGraphicsContext.restoreGraphicsState()
        NSGradient(
            starting: NSColor(srgbRed: 0.46, green: 0.37, blue: 0.99, alpha: 1),
            ending: NSColor(srgbRed: 0.29, green: 0.18, blue: 0.84, alpha: 1))!.draw(in: base, angle: -75)
        if mobile {
            context.cgContext.translateBy(x: -102.4, y: -102.4)
            context.cgContext.scaleBy(x: 1.2, y: 1.2)
        }
        NSColor.white.setFill()
        for rect in [
            NSRect(x: 242, y: 242, width: 208, height: 540), NSRect(x: 498, y: 468, width: 284, height: 314),
            NSRect(x: 498, y: 242, width: 284, height: 178),
        ] {
            NSBezierPath(roundedRect: rect, xRadius: 46, yRadius: 46).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 1 ? "" : "@2x"
        let name = mobile ? "DexPanels.png" : "icon_\(size)x\(size)\(suffix).png"
        try image.representation(using: .png, properties: [:])!.write(
            to: directory.appendingPathComponent(name))
    }
}
