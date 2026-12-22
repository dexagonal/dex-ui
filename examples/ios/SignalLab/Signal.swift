import Foundation
import SwiftUI

enum Copy {
    static let brand = "Dex Panels"
    static let lab = "Signal lab"
    static let reset = "Reset signal"
    static let standard = "Use standard panels"
    static let aurora = "Use Aurora panels"
    static let paper = "Use Paper panels"
    static let theme = "Switch theme"
    static let light = "Light"
    static let dark = "Dark"
    static let waveform = "Waveform"
    static let frequency = "Frequency"
    static let blend = "Overtones"
    static let phase = "Phase"
    static let gain = "Gain"
    static let add = "Add a note about this signal."
    static let local = "Stored on this device"
    static let selected = "Selected signal"
    static let fundamental = "Fundamental"
    static let harmonics = "Harmonic levels"
    static let library = "Signal presets"
    static let time = "10 ms"
    static let zero = "0 ms"
    static let presets = [
        "Violet tide", "Soft pulse", "Copper wire", "Glass bell", "Deep current", "Night train",
    ]
    static let custom = "Custom"
    static let hz = "Hz"
    static let fail = "Could not open this layout."
    static let panels = ["Library", "Scope", "Spectrum", "Controls", "Notes"]
}

struct Signal: Codable, Equatable {
    var preset: Int
    var frequency: Double
    var blend: Double
    var phase: Double
    var gain: Double

    static let presets = [
        Signal(preset: 0, frequency: 320, blend: 0.72, phase: 36, gain: 0.86),
        Signal(preset: 1, frequency: 180, blend: 0.27, phase: 100, gain: 0.72),
        Signal(preset: 2, frequency: 440, blend: 0.92, phase: 260, gain: 0.82),
        Signal(preset: 3, frequency: 580, blend: 0.5, phase: 310, gain: 0.8),
        Signal(preset: 4, frequency: 140, blend: 0.87, phase: 117, gain: 0.93),
        Signal(preset: 5, frequency: 260, blend: 0.56, phase: 205, gain: 0.95),
    ]

    var name: String { self == Self.presets[preset] ? Copy.presets[preset] : Copy.custom }
    var pitch: String { "\(Int(frequency.rounded())) \(Copy.hz)" }
    var levels: [Double] {
        [0.59, blend * 0.27, blend * 0.15, blend * 0.09, blend * 0.05, blend * 0.03].map { $0 * gain }
    }

    var isValid: Bool {
        Self.presets.indices.contains(preset) && (100...700).contains(frequency)
            && (0...1).contains(blend) && (0...360).contains(phase) && (0.1...1).contains(gain)
    }

    func oscillator() -> (Double, Double) -> Double {
        let amps = levels
        let base = phase * .pi / 180
        let rate = Double.pi * 2 * frequency / 100
        return { t, shift in
            let a = rate * t
            var y = amps[0] * sin(a)
            for i in 1..<amps.count {
                y += amps[i] * sin(a * Double(i + 1) + base + shift)
            }
            return y
        }
    }

    var tint: Color { [.indigo, .teal, .orange, .blue, .purple, .pink][preset] }
}

struct Wave: View {
    let signal: Signal
    var small = false

    var body: some View {
        Canvas { context, size in
            let w = size.width
            let h = size.height
            if !small {
                for i in 0...10 {
                    var path = Path()
                    let x = w * CGFloat(i) / 10
                    let y = h * CGFloat(i) / 10
                    path.move(to: .init(x: x, y: 0))
                    path.addLine(to: .init(x: x, y: h))
                    path.move(to: .init(x: 0, y: y))
                    path.addLine(to: .init(x: w, y: y))
                    context.stroke(
                        path, with: .color(.secondary.opacity(i == 5 ? 0.4 : 0.17)), lineWidth: 0.7)
                }
            }
            let sample = signal.oscillator()
            let count = small ? 80 : max(256, Int(w))
            for trail in (0...(small ? 0 : 11)).reversed() {
                var curve = Path()
                for i in 0...count {
                    let x = Double(i) / Double(count)
                    let y = sample(x, Double(trail) * 0.14)
                    let p = CGPoint(x: w * x, y: h * (0.5 - 0.44 * y))
                    if i == 0 { curve.move(to: p) } else { curve.addLine(to: p) }
                }
                context.stroke(
                    curve, with: .color(signal.tint.opacity(trail == 0 ? 1 : 0.18)),
                    lineWidth: trail == 0 && !small ? 2.5 : 1)
            }
        }.accessibilityLabel(Copy.waveform).accessibilityValue(signal.pitch)
    }
}
