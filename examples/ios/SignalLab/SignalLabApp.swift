import DexPanels
import SwiftUI

@main
struct SignalLabApp: App {
    var body: some Scene {
        WindowGroup { SignalLab() }
    }
}

struct SignalLab: View {
    @AppStorage("signal.notes") var notes = ""
    @AppStorage("signal.dark") var dark = false
    @State private var signal: Signal
    @State private var workspace: PanelStore?

    init() {
        let defaults = UserDefaults.standard
        let config = defaults.data(forKey:"signal.config").flatMap { try? JSONDecoder().decode(Signal.self,from:$0) }
        _signal = State(initialValue:config ?? Signal.presets[0])
        let ids = ["library","scope","spectrum","controls","notes"]
        let icons = ["square.grid.2x2","waveform","chart.bar","slider.horizontal.3","square.and.pencil"]
        let panels = ids.indices.map { index in
            var policy = PanelPolicy()
            if index == 0 || index == 3 { policy.minWidth = 196 }
            return Panel(ids[index],title:Copy.panels[index],icon:icons[index],policy:policy)
        }
        let initial = Bundle.main.url(forResource:"studio",withExtension:"json").flatMap { try? Data(contentsOf:$0) }
        let store = [defaults.data(forKey:"signal.layout"),initial].compactMap { $0 }.lazy
            .compactMap { try? PanelStore(panels:panels,layout:$0) }.first
        store?.onCommit = { defaults.set($0,forKey:"signal.layout") }
        _workspace = State(initialValue:store)
    }

    var body: some View {
        VStack(spacing:10) {
            HStack(spacing:10) {
                Image(systemName:"rectangle.split.2x2.fill").font(.title2).foregroundStyle(.indigo)
                Text(Copy.brand).font(.headline)
                Text(Copy.lab).font(.subheadline).foregroundStyle(.secondary)
                Spacer()
                Button { dark.toggle() } label: {
                    Image(systemName:dark ? "sun.max" : "moon").frame(width:44,height:44)
                }.accessibilityLabel(Copy.theme)
            }.padding(.leading,14)
            if let workspace {
                PanelWorkspace(store:workspace,theme:palette) { id in
                    SignalContent(id:id,signal:$signal,notes:$notes)
                }
            } else { Text(Copy.fail) }
        }
        .padding(.horizontal,8).background(Color(uiColor:.secondarySystemBackground))
        .tint(.indigo).preferredColorScheme(dark ? .dark : .light)
        .onChange(of:signal) {
            UserDefaults.standard.set(try? JSONEncoder().encode(signal),forKey:"signal.config")
        }
    }

    private var palette: PanelTheme {
        var t = PanelTheme()
        t.accent = .indigo
        return t
    }
}
