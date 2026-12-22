package com.dexagonal.panels

import android.graphics.RuntimeShader
import androidx.annotation.RequiresApi
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.ShaderBrush

@RequiresApi(33)
@Composable
internal fun ShaderLayer(source: String, context: PanelBackgroundContext) {
    val shader = remember(source) {
        try {
            RuntimeShader(source).apply {
                setFloatUniform("time", 0f)
                setFloatUniform("resolution", 1f, 1f)
            }
        } catch (_: IllegalArgumentException) { null }
    }
    if (shader == null) {
        SideEffect { context.shaderFailed = true }
        return
    }
    val brush = remember(shader) { ShaderBrush(shader) }
    Box(Modifier.fillMaxSize().drawBehind {
        if (size.isEmpty()) return@drawBehind
        shader.setFloatUniform("time", context.seconds)
        shader.setFloatUniform("resolution", size.width, size.height)
        drawRect(brush)
    })
}

internal const val auroraSource = """
uniform float2 resolution;
uniform float time;
half4 main(float2 p) {
    float2 uv = p / resolution;
    uv.y = 1.0 - uv.y;
    float x = uv.x + 0.03 * sin(time + 4.0 * uv.y);
    float y = uv.y - 0.44 - 0.19 * sin(5.5*x + 0.5*time) - 0.08 * cos(8.0*x - 0.7*time);
    float fold = y + 0.24*sin(4.5*x + 0.42*time + 2.35*y) - 0.15*cos(2.0*x - 0.22*time);
    float edge = fold + 0.045*sin(x*8.3 + 0.38*time);
    float3 c = mix(float3(0.045,0.044,0.16),float3(0.32,0.19,0.83),0.09+0.65*exp(-y*y/0.09));
    c = mix(c,float3(0.09,0.89,0.98),0.88*exp(-pow(abs(fold+0.15),2.0)/0.031-(x-0.22)*(x-0.22)/0.17));
    c = mix(c,float3(0.98,0.33,0.79),0.91*exp(-pow(abs(edge-0.11),2.0)/0.034-(x-0.79)*(x-0.79)/0.13));
    float lines = pow(0.5+0.5*cos(edge*165.0+1.4*sin(7.0*x+time)),9.0)*exp(-edge*edge/0.011);
    return half4(mix(c,float3(0.98,0.86,1.0),0.55*exp(-edge*edge/0.001)+0.25*lines),1.0);
}
"""
