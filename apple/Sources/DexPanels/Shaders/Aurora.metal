#include <metal_stdlib>
using namespace metal;

[[ stitchable ]] half4 dexAurora(float2 p, half4 original, float2 size, float time) {
    float2 uv = p / max(float2(1.0), size);
    uv.y = 1.0 - uv.y;
    float x = uv.x + 0.03 * sin(time + 4.0 * uv.y);
    float y = uv.y - 0.44 - 0.19 * sin(5.5*x + 0.5*time) - 0.08 * cos(8.0*x - 0.7*time);
    float fold = y + 0.24*sin(4.5*x + 0.42*time + 2.35*y) - 0.15*cos(2.0*x - 0.22*time);
    float edge = fold + 0.045*sin(x*8.3 + 0.38*time);
    float3 c = mix(float3(0.045,0.044,0.16),float3(0.32,0.19,0.83),0.09+0.65*exp(-y*y/0.09));
    c = mix(c,float3(0.09,0.89,0.98),0.88*exp(-powr(abs(fold+0.15),2.0f)/0.031-(x-0.22)*(x-0.22)/0.17));
    c = mix(c,float3(0.98,0.33,0.79),0.91*exp(-powr(abs(edge-0.11),2.0f)/0.034-(x-0.79)*(x-0.79)/0.13));
    float lines = powr(0.5+0.5*cos(edge*165.0+1.4*sin(7.0*x+time)),9.0f)*exp(-edge*edge/0.011);
    return half4(half3(mix(c,float3(0.98,0.86,1.0),0.55*exp(-edge*edge/0.001)+0.25*lines)), original.a);
}
