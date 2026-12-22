package com.dexagonal.showcase

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sin

internal object Copy {
    const val brand = "Dex Panels"
    const val lab = "Signal lab"
    const val standard = "Use standard panels"
    const val aurora = "Use Aurora panels"
    const val paper = "Use Paper panels"
    const val theme = "Switch theme"
    const val reset = "Reset signal"
    const val waveform = "Waveform"
    const val frequency = "Frequency"
    const val blend = "Overtones"
    const val phase = "Phase"
    const val gain = "Gain"
    const val editor = "Add a note about this signal."
    const val local = "Stored on this device"
    const val harmonics = "Harmonic levels"
    const val end = "10 ms"
    const val start = "0 ms"
    const val custom = "Custom"
    const val hz = "Hz"
    val titles = listOf("Library", "Scope", "Spectrum", "Controls", "Notes")
    val names = listOf("Violet tide", "Soft pulse", "Copper wire", "Glass bell", "Deep current", "Night train")
}

internal data class Signal(val index: Int, val frequency: Int, val blend: Int, val phase: Int, val gain: Int) {
    val pitch get() = "$frequency ${Copy.hz}"
    val title get() = if (this == presets[index]) Copy.names[index] else Copy.custom
    val color get() = colors[index]
    val levels get() = floatArrayOf(0.59f, 0.0027f*blend, 0.0015f*blend, 0.0009f*blend, 0.0005f*blend, 0.0003f*blend)
        .map { it * gain/100f }
    companion object {
        val colors = listOf(0xFF6950EA,0xFF009A94,0xFFE87322,0xFF2073D8,0xFFA252D6,0xFFE14377).map { Color(it) }
        val presets = listOf(
            Signal(0,320,72,36,86), Signal(1,180,27,100,72), Signal(2,440,92,260,82),
            Signal(3,580,50,310,80), Signal(4,140,87,117,93), Signal(5,260,56,205,95)
        )
    }
}

@Composable
internal fun Wave(signal: Signal, modifier: Modifier, small: Boolean = false) {
    val levels = signal.levels
    val grid = androidx.compose.material3.MaterialTheme.colorScheme.onSurface
    Canvas(modifier) {
        if (!small) for (i in 0..10) {
            val x = size.width*i/10f
            val y = size.height*i/10f
            drawLine(grid.copy(alpha=0.1f), Offset(x,0f), Offset(x,size.height))
            drawLine(grid.copy(alpha=if (i==5) 0.35f else 0.1f), Offset(0f,y),Offset(size.width,y))
        }
        val n = if (small) 88 else (size.width/density).toInt().coerceIn(260, 1000)
        val line = Path()
        val offset = signal.phase*PI/180
        for (trail in (if (small) 0 else 11) downTo 0) {
            line.reset()
            for (i in 0..n) {
                val angle = 2*PI*signal.frequency*i/(100*n)
                var value = levels[0] * sin(angle)
                for (j in 1 until levels.size) value += levels[j]*sin(angle*(j+1)+offset+trail*0.14)
                val x = size.width*i/n
                val y = size.height*(0.5f-0.44f*value.toFloat())
                if (i==0) line.moveTo(x,y) else line.lineTo(x,y)
            }
            drawPath(line, signal.color.copy(alpha=if (trail==0) 1f else 0.18f),
                style=Stroke(width=if (trail==0 && !small) 2.4.dp.toPx() else 1.dp.toPx()))
        }
    }
}

@Composable
internal fun Symbol(i: Int, color: Color) {
    Canvas(Modifier.size(20.dp)) {
        fun segment(x: Int,y: Int,xx: Int,yy: Int) = drawLine(color, Offset(x.dp.toPx(),y.dp.toPx()),
            Offset(xx.dp.toPx(),yy.dp.toPx()), 1.65.dp.toPx(), StrokeCap.Round)
        when (i) {
            0 -> for (x in listOf(2,11)) for (y in listOf(2,11)) {
                segment(x,y,x+6,y); segment(x,y+6,x+6,y+6); segment(x,y,x,y+6); segment(x+6,y,x+6,y+6)
            }
            1 -> listOf(3,6,9,5,2).forEachIndexed { k,h -> segment(2+k*4,10-h,2+k*4,10+h) }
            2 -> listOf(5,9,16,12).forEachIndexed { k,h -> segment(3+k*5,18-h,3+k*5,18) }
            3 -> listOf(6,14,9).forEachIndexed { k,x -> segment(2,4+k*6,18,4+k*6); segment(x,2+k*6,x,6+k*6) }
            else -> { segment(3,2,17,2); segment(3,2,3,18); segment(17,2,17,18); segment(3,18,17,18); segment(6,7,14,7); segment(6,12,12,12) }
        }
    }
}
