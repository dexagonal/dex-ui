import AppKit

// Generate the native icon from the same three rectangles used by the desktop toolbar.
let directory = URL(fileURLWithPath:CommandLine.arguments[1], isDirectory:true)
try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
for size in [16,32,128,256,512] {
    for scale in [1,2] {
        let n=size*scale
        let image = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,
            samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        let context=NSGraphicsContext(bitmapImageRep:image)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=context
        let scalar=CGFloat(n)/1024
        context.cgContext.scaleBy(x:scalar,y:scalar)
        let base=NSBezierPath(roundedRect:NSRect(x:92,y:92,width:840,height:840),xRadius:192,yRadius:192)
        let shadow=NSShadow()
        shadow.shadowBlurRadius=24
        shadow.shadowOffset=NSSize(width:0,height:-12)
        shadow.shadowColor=NSColor.black.withAlphaComponent(0.20)
        NSGraphicsContext.saveGraphicsState()
        shadow.set()
        NSColor.systemIndigo.setFill()
        base.fill()
        NSGraphicsContext.restoreGraphicsState()
        NSGradient(starting:NSColor(srgbRed:0.46,green:0.37,blue:0.99,alpha:1),
            ending:NSColor(srgbRed:0.29,green:0.18,blue:0.84,alpha:1))!.draw(in:base,angle:-75)
        NSColor.white.setFill()
        for rect in [NSRect(x:242,y:242,width:208,height:540),NSRect(x:498,y:468,width:284,height:314),
                    NSRect(x:498,y:242,width:284,height:178)] {
            NSBezierPath(roundedRect:rect,xRadius:46,yRadius:46).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        let suffix=scale==1 ? "" : "@2x"
        try image.representation(using:.png,properties:[:])!.write(to:directory.appendingPathComponent("icon_\(size)x\(size)\(suffix).png"))
    }
}
