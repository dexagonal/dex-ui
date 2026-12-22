fn color(uv:vec2f, time:f32) -> vec3f {
    let x=uv.x+0.03*sin(time+4.0*uv.y);
    let y=uv.y-0.44-0.19*sin(5.5*x+0.5*time)-0.08*cos(8.0*x-0.7*time);
    let fold=y+0.24*sin(4.5*x+0.42*time+2.35*y)-0.15*cos(2.0*x-0.22*time);
    let edge=fold+0.045*sin(x*8.3+0.38*time);
    var c=mix(vec3f(0.045,0.044,0.16),vec3f(0.32,0.19,0.83),0.09+0.65*exp(-y*y/0.09));
    c=mix(c,vec3f(0.09,0.89,0.98),0.88*exp(-pow(abs(fold+0.15),2.0)/0.031-(x-0.22)*(x-0.22)/0.17));
    c=mix(c,vec3f(0.98,0.33,0.79),0.91*exp(-pow(abs(edge-0.11),2.0)/0.034-(x-0.79)*(x-0.79)/0.13));
    let lines=pow(0.5+0.5*cos(edge*165.0+1.4*sin(7.0*x+time)),9.0)*exp(-edge*edge/0.011);
    return mix(c,vec3f(0.98,0.86,1.0),0.55*exp(-edge*edge/0.001)+0.25*lines);
}
