package com.dexagonal.showcase

import android.os.Bundle
import androidx.core.content.edit
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.dexagonal.panels.Panel
import com.dexagonal.panels.PanelPolicy
import com.dexagonal.panels.PanelStore
import com.dexagonal.panels.PanelWorkspace
import com.dexagonal.panels.PanelBindings
import com.dexagonal.panels.PanelSettings
import com.dexagonal.panels.PanelText

class MainActivity : ComponentActivity() {
    private val prefs by lazy {
        val profile = if (BuildConfig.DEBUG) intent.getStringExtra("demoProfile")
            ?.takeIf { it.matches(Regex("[a-zA-Z0-9-]{1,48}")) } else null
        getSharedPreferences(profile?.let { "signal-lab-test-$it" } ?: "signal-lab", MODE_PRIVATE)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val inputs = listOf("library","scope","spectrum","controls","notes").mapIndexed { index,id ->
            Panel(id,Copy.titles[index],PanelPolicy(minWidth = if (index == 0 || index == 3) 196 else 168,
                split = true, clone = true)) {
                Symbol(index,it)
            }
        }
        val fallback = assets.open("studio.json").bufferedReader().use { it.readText() }
        fun workspace(raw: String) = PanelStore(inputs,raw) { prefs.edit { putString("layout", it) } }
        val store = runCatching { workspace(prefs.getString("layout",null) ?: fallback) }.getOrElse { workspace(fallback) }
        prefs.getString("rules", null)?.let { json -> runCatching { store.configure(PanelPolicy.decode(json)) } }
        prefs.getString("keys", null)?.let { json -> runCatching { store.bind(PanelBindings.decode(json)) } }
        store.onPreferences = { keys, policies ->
            prefs.edit { putString("keys", keys.encode()); putString("rules", PanelPolicy.encode(policies)) }
        }
        setContent { SignalLab(store, fallback) }
    }

    @Composable
    private fun SignalLab(store: PanelStore, initial: String) {
        var settings by remember { mutableStateOf(false) }
        val labels = remember { PanelText() }
        var style by remember { mutableStateOf(LabStyle.Standard) }
        val appearance = remember(style) { style.appearance() }
        var dark by remember { mutableStateOf(prefs.getBoolean("dark",false)) }
        var signal by remember { mutableStateOf(loadSignal()) }
        var notes by remember { mutableStateOf(prefs.getString("notes","") ?: "") }
        val colors = if (dark) darkColorScheme(primary = Color(0xFFB7A7FF),surface = Color(0xFF1E2029),
            surfaceContainer = Color(0xFF11141B)) else lightColorScheme(primary = Color(0xFF5C48D5),
            surface = Color.White,surfaceContainer = Color(0xFFF0F1F7),onSurfaceVariant = Color(0xFF606575))
        MaterialTheme(colorScheme = colors) {
            Surface(Modifier.fillMaxSize(),color=colors.surfaceContainer) {
                Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 8.dp)) {
                    Row(Modifier.fillMaxWidth().padding(start=8.dp),verticalAlignment=Alignment.CenterVertically) {
                        Symbol(0,colors.primary)
                        Spacer(Modifier.width(10.dp))
                        Text(Copy.brand,fontWeight=FontWeight.Bold,fontSize=18.sp)
                        Spacer(Modifier.width(12.dp))
                        Text(Copy.lab,modifier=Modifier.weight(1f),fontSize=14.sp,color=colors.onSurfaceVariant)
                        IconButton({ style = style.next }, Modifier.testTag("panel-style")
                            .semantics { contentDescription = style.next.label }) {
                            Text("◈",color = colors.primary,fontSize = 23.sp)
                        }
                        IconButton({ dark = !dark; prefs.edit { putBoolean("dark", dark) } },
                            Modifier.semantics { contentDescription = Copy.theme }) {
                            Text(if (dark) "☀" else "◐",color=colors.primary,fontSize=21.sp)
                        }
                        IconButton({ settings = true }, Modifier.testTag("settings")
                            .semantics { contentDescription = labels.settings }) {
                            Text("⚙",color=colors.primary,fontSize=22.sp)
                        }
                    }
                    if (settings) PanelSettings(store, labels, editPolicies = true, initial = initial) { settings = false }
                    PanelWorkspace(store, Modifier.fillMaxSize(), labels = labels, settings = { settings = true }, appearance = appearance) { id ->
                        when(id) {
                            "library" -> Library(signal) { signal=it; saveSignal(it) }
                            "scope" -> Scope(signal)
                            "spectrum" -> Spectrum(signal)
                            "controls" -> Controls(signal, update = { signal=it }, save = { saveSignal(signal) })
                            "notes" -> Notes(signal,notes) { notes=it; prefs.edit { putString("notes", it) } }
                        }
                    }
                }
            }
        }
    }

    private fun loadSignal(): Signal = with(prefs) {
        val s = Signal.presets.getOrElse(getInt("preset",0)) { Signal.presets.first() }
        s.copy(frequency=getInt("frequency",s.frequency).coerceIn(100,700),blend=getInt("blend",s.blend).coerceIn(0,100),
            phase=getInt("phase",s.phase).coerceIn(0,360),gain=getInt("gain",s.gain).coerceIn(10,100))
    }

    private fun saveSignal(s: Signal) {
        prefs.edit {
            putInt("preset", s.index)
            putInt("frequency", s.frequency)
            putInt("blend", s.blend)
            putInt("phase", s.phase)
            putInt("gain", s.gain)
        }
    }
}
