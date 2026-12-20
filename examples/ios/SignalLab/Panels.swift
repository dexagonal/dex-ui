import SwiftUI

struct SignalContent: View {
    let id: String
    @Binding var signal: Signal
    @Binding var notes: String

    @ViewBuilder var body: some View {
        switch id {
        case "library": library
        case "scope": scope
        case "controls": controls
        case "spectrum": spectrum
        default: editor
        }
    }

    var library: some View {
        ScrollView {
            VStack(spacing: 6) {
                ForEach(Signal.presets, id: \.preset) { sample in
                    let selected = sample == signal
                    Button {
                        signal = sample
                    } label: {
                        HStack(spacing: 8) {
                            Wave(signal: sample, small: true).frame(width: 36, height: 36).accessibilityHidden(
                                true)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(sample.name).font(.subheadline.weight(.medium)).lineLimit(1)
                                    .minimumScaleFactor(0.78)
                                Text(sample.pitch).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                            }
                            Spacer(minLength: 0)
                            if selected {
                                Image(systemName: "checkmark.circle.fill").foregroundStyle(signal.tint)
                            }
                        }.padding(.horizontal, 9).padding(.vertical, 14)
                            .background(
                                selected ? sample.tint.opacity(0.10) : .clear, in: .rect(cornerRadius: 10))
                    }.buttonStyle(.plain)
                        .accessibilityIdentifier("preset-\(sample.preset)").accessibilityAddTraits(
                            selected ? .isSelected : [])
                }
            }.padding(10)
        }
    }

    var scope: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(signal.name).font(.title2.bold()).accessibilityIdentifier("signal-name")
                    Text(Copy.waveform).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Text(signal.pitch).font(.headline.monospacedDigit()).foregroundStyle(signal.tint)
            }
            Wave(signal: signal)
            HStack {
                Text(Copy.zero)
                Spacer()
                Text(Copy.time)
            }.font(.caption.monospacedDigit()).foregroundStyle(.secondary)
        }.padding(20)
    }

    var controls: some View {
        ScrollView {
            VStack(spacing: 20) {
                row(Copy.frequency, $signal.frequency, 100...700, 5, signal.pitch)
                row(
                    Copy.blend, $signal.blend, 0...1, 0.01,
                    signal.blend.formatted(.percent.precision(.fractionLength(0))))
                row(Copy.phase, $signal.phase, 0...360, 1, "\(Int(signal.phase))°")
                row(
                    Copy.gain, $signal.gain, 0.1...1, 0.01,
                    signal.gain.formatted(.percent.precision(.fractionLength(0))))
                Button(Copy.reset) { signal = Signal.presets[signal.preset] }
                    .buttonStyle(.bordered).frame(minHeight: 44)
                Wave(signal: signal).frame(height: 100)
            }.padding(18)
        }.tint(signal.tint)
    }

    func row(
        _ name: String, _ value: Binding<Double>, _ bounds: ClosedRange<Double>, _ step: Double, _ text: String
    ) -> some View {
        VStack(spacing: 6) {
            HStack {
                Text(name).font(.subheadline.weight(.medium))
                Spacer()
                Text(text).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            Slider(value: value, in: bounds, step: step) { Text(name) }.accessibilityValue(text)
        }
    }

    var spectrum: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(Copy.harmonics).font(.headline)
                Spacer()
                Text(signal.pitch).foregroundStyle(.secondary)
            }
            HStack(alignment: .bottom, spacing: 12) {
                ForEach(0..<6, id: \.self) { i in
                    let level = signal.levels[i]
                    VStack(spacing: 6) {
                        GeometryReader { geo in
                            ZStack(alignment: .bottom) {
                                RoundedRectangle(cornerRadius: 5).fill(signal.tint.opacity(0.07))
                                RoundedRectangle(cornerRadius: 5).fill(
                                    signal.tint.opacity(1 - Double(i) * 0.09)
                                )
                                .frame(height: max(1, geo.size.height * level / 0.6))
                            }
                        }
                        Text("\(i+1)×").font(.caption.monospacedDigit())
                    }.accessibilityElement(children: .combine).accessibilityValue(level.formatted(.percent))
                }
            }
        }.padding(18)
    }

    var editor: some View {
        VStack(alignment: .leading) {
            Text(signal.name).font(.headline)
            TextEditor(text: $notes)
                .accessibilityLabel(Copy.panels[4])
                .overlay(alignment: .topLeading) {
                    if notes.isEmpty {
                        Text(Copy.add).foregroundStyle(.secondary).padding(7).allowsHitTesting(false)
                    }
                }
            Text(Copy.local).font(.caption).foregroundStyle(.secondary)
        }.padding(16)
    }
}
