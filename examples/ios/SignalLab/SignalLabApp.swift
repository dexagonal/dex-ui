import DexPanels
import SwiftUI

@main
struct SignalLabApp: App {
    var body: some Scene {
        WindowGroup { SignalLab() }
    }
}

@MainActor
private enum LabStorage {
    static let defaults: UserDefaults = {
        #if DEBUG
            if let profile = ProcessInfo.processInfo.environment["DEX_TEST_PROFILE"],
                let suite = UserDefaults(suiteName: "com.dexagonal.panels.test." + profile)
            {
                return suite
            }
        #endif
        return .standard
    }()

    static func read<Value: Decodable>(_ type: Value.Type, key: String) -> Value? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    static func save<Value: Encodable>(_ value: Value, key: String) {
        if let data = try? JSONEncoder().encode(value) { defaults.set(data, forKey: key) }
    }

    static func attach(to store: PanelStore) {
        if let rules = read([String: PanelPolicy].self, key: "signal.rules") {
            try? store.configure(rules)
        }
        if let keys = read(PanelBindings.self, key: "signal.keys") { try? store.bind(keys) }
        store.onCommit = { defaults.set($0, forKey: "signal.layout") }
        store.onPreferences = { keys, rules in
            save(keys, key: "signal.keys")
            save(rules, key: "signal.rules")
        }
    }
}

struct SignalLab: View {
    @AppStorage("signal.notes", store: LabStorage.defaults) private var notes = ""
    @AppStorage("signal.dark", store: LabStorage.defaults) private var dark = false
    @State private var signal: Signal
    @State private var workspace: PanelStore?
    @State private var showingSettings = false
    private let initial: Data?

    init() {
        let config = LabStorage.read(Signal.self, key: "signal.config")
        _signal = State(initialValue: config.flatMap { $0.isValid ? $0 : nil } ?? Signal.presets[0])
        let ids = ["library", "scope", "spectrum", "controls", "notes"]
        let icons = ["square.grid.2x2", "waveform", "chart.bar", "slider.horizontal.3", "square.and.pencil"]
        let panels = ids.indices.map { index in
            var policy = PanelPolicy()
            if index == 0 || index == 3 { policy.minWidth = 196 }
            return Panel(ids[index], title: Copy.panels[index], icon: icons[index], policy: policy)
        }
        initial = Bundle.main.url(forResource: "studio", withExtension: "json").flatMap {
            try? Data(contentsOf: $0)
        }
        let store = [LabStorage.defaults.data(forKey: "signal.layout"), initial].compactMap { $0 }.lazy
            .compactMap { try? PanelStore(panels: panels, layout: $0) }.first
        if let store { LabStorage.attach(to: store) }
        _workspace = State(initialValue: store)
    }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "rectangle.split.2x2.fill").font(.title2).foregroundStyle(.indigo)
                Text(Copy.brand).font(.headline)
                Text(Copy.lab).font(.subheadline).foregroundStyle(.secondary)
                Spacer(minLength: 0)
                Button {
                    dark.toggle()
                } label: {
                    Image(systemName: dark ? "sun.max" : "moon").frame(width: 44, height: 44)
                }.accessibilityLabel(Copy.theme)
                Button {
                    showingSettings = true
                } label: {
                    Image(systemName: "gearshape").frame(width: 44, height: 44)
                }.accessibilityLabel(PanelLabels().settings).accessibilityIdentifier("settings").disabled(
                    workspace == nil)
            }.padding(.leading, 12).lineLimit(1).minimumScaleFactor(0.7)
            if let workspace {
                PanelWorkspace(store: workspace, theme: palette, settings: { showingSettings = true }) { id in
                    SignalContent(id: id, signal: $signal, notes: $notes)
                }.sheet(isPresented: $showingSettings) {
                    PanelSettings(store: workspace, editPolicies: true, initial: initial)
                }
            } else {
                Text(Copy.fail)
            }
        }
        .padding(.horizontal, 8).background(Color(uiColor: .secondarySystemBackground))
        .tint(.indigo).preferredColorScheme(dark ? .dark : .light)
        .onChange(of: signal) { LabStorage.save(signal, key: "signal.config") }
    }

    private var palette: PanelTheme {
        var t = PanelTheme()
        t.accent = .indigo
        return t
    }
}
