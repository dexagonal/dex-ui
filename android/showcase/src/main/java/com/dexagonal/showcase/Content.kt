package com.dexagonal.showcase

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

@Composable
internal fun Library(signal: Signal, choose: (Signal) -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (sample in Signal.presets) {
            Surface(onClick = { choose(sample) }, shape = RoundedCornerShape(10.dp),
                color = if (sample == signal) sample.color.copy(alpha=0.1f) else Color.Transparent,
                modifier = Modifier.fillMaxWidth().testTag("preset-${sample.index}").semantics { selected = sample == signal }) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Wave(sample,Modifier.size(42.dp,36.dp),small=true)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(sample.title,fontWeight = FontWeight.Medium,fontSize=14.sp)
                        Text(sample.pitch,fontSize=12.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (sample == signal) Text("✓",color=sample.color)
                }
            }
        }
    }
}

@Composable
internal fun Scope(signal: Signal) {
    Column(Modifier.fillMaxSize().padding(18.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(signal.title,fontWeight=FontWeight.Bold,fontSize=22.sp,modifier=Modifier.testTag("signal-name"))
                Text(Copy.waveform,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=13.sp)
            }
            Text(signal.pitch,color=signal.color,fontWeight=FontWeight.SemiBold,fontSize=17.sp)
        }
        Wave(signal,Modifier.fillMaxWidth().weight(1f))
        Row(Modifier.fillMaxWidth(), horizontalArrangement=Arrangement.SpaceBetween) {
            Text(Copy.start,fontSize=12.sp)
            Text(Copy.end,fontSize=12.sp)
        }
    }
}

@Composable
internal fun Controls(s: Signal, update: (Signal) -> Unit, save: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(14.dp)) {
        Control(Copy.frequency,s.frequency,100f..700f,s.pitch,s.color,save) { update(s.copy(frequency=it)) }
        Control(Copy.blend,s.blend,0f..100f,"${s.blend}%",s.color,save) { update(s.copy(blend=it)) }
        Control(Copy.phase,s.phase,0f..360f,"${s.phase}°",s.color,save) { update(s.copy(phase=it)) }
        Control(Copy.gain,s.gain,10f..100f,"${s.gain}%",s.color,save) { update(s.copy(gain=it)) }
        FilledTonalButton({ update(Signal.presets[s.index]); save() },Modifier.align(Alignment.CenterHorizontally)) {
            Text(Copy.reset)
        }
        Wave(s,Modifier.fillMaxWidth().height(100.dp))
    }
}

@Composable
private fun Control(title: String, value: Int, range: ClosedFloatingPointRange<Float>, display: String,
                    color: Color, save: () -> Unit, onValue: (Int) -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            Text(title,fontSize=14.sp,fontWeight=FontWeight.Medium)
            Text(display,fontSize=14.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Slider(value.toFloat(),{ onValue(it.roundToInt()) },
            Modifier.semantics { contentDescription = title },valueRange=range,onValueChangeFinished=save,
            colors=SliderDefaults.colors(thumbColor=color,activeTrackColor=color,inactiveTrackColor=color.copy(alpha=0.14f)))
    }
}

@Composable
internal fun Spectrum(signal: Signal) {
    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            Text(Copy.harmonics,fontWeight=FontWeight.SemiBold)
            Text(signal.pitch,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.weight(1f),horizontalArrangement=Arrangement.spacedBy(9.dp)) {
            signal.levels.forEachIndexed { index, level ->
                Column(Modifier.weight(1f),horizontalAlignment=Alignment.CenterHorizontally) {
                    Box(Modifier.fillMaxWidth().weight(1f).background(signal.color.copy(alpha=0.08f),RoundedCornerShape(6.dp)),
                        contentAlignment=Alignment.BottomCenter) {
                        Box(Modifier.fillMaxWidth().fillMaxHeight(level / 0.6f)
                            .background(signal.color.copy(alpha=1-index*0.09f),RoundedCornerShape(6.dp)))
                    }
                    Text("${index+1}×",fontSize=12.sp,modifier=Modifier.semantics {
                        stateDescription = "${(level*100).roundToInt()}%"
                    })
                }
            }
        }
    }
}

@Composable
internal fun Notes(signal: Signal, text: String, update: (String) -> Unit) {
    Column(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Text(signal.title,fontWeight=FontWeight.SemiBold)
        OutlinedTextField(text,update,Modifier.fillMaxWidth().weight(1f).testTag("notes"),
            placeholder={ Text(Copy.editor) })
        Text(Copy.local,fontSize=12.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
