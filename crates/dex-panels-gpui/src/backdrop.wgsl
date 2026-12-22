// First vector contains time, window extent and the number of frosted regions.
// Each region encodes its bounding rectangle, blur, saturation and optional polygon.
@group(0) @binding(0) var<storage, read> settings:array<vec4f>;
@group(0) @binding(1) var<storage, read_write> pixels:array<u32>;

fn inside(offset:u32, count:u32, p:vec2f)->bool{
    if(count==0u){return true;}
    var hit=false;
    var a=settings[offset+count-1u].xy;
    for(var i=0u;i<count;i++){
        let b=settings[offset+i].xy;
        if((b.y>p.y)!=(a.y>p.y) && p.x<(a.x-b.x)*(p.y-b.y)/(a.y-b.y)+b.x){hit=!hit;}
        a=b;
    }
    return hit;
}

fn filter_at(p:vec2f) -> vec2f {
    var offset=1u;
    for(var i=0u;i<u32(settings[0].w);i++){
        let rect=settings[offset];
        let f=settings[offset+1u];
        let count=u32(f.z);
        offset+=2u;
        let q=p-rect.xy;
        if(all(q>=vec2f(0.0)) && all(q<=rect.zw)){
            // f.w is zero for arbitrary polygons. For regular corners only
            // pixels near both edges can be outside the panel's path.
            if(f.w>0.0 && any(min(q,rect.zw-q)>=vec2f(f.w))){return f.xy;}
            if(inside(offset,count,q)){return f.xy;}
        }
        offset+=count;
    }
    return vec2f(0.0,1.0);
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
    let frame=settings[0];
    let unit=(vec2f(id.xy)+vec2f(0.5))/vec2f(512.0,288.0);
    let uv=vec2f(unit.x,1.0-unit.y);
    let surface=filter_at(unit*frame.yz);
    var c=color(uv,frame.x);
    if(surface.x>0.0){
        let radius=surface.x/max(vec2f(1.0),frame.yz);
        var acc=c*4.0;
        for(var i=0;i<12;i++){
            let a=f32(i)*2.399963;
            let delta=vec2f(cos(a),sin(a))*radius*sqrt((f32(i)+1.0)/6.0);
            acc+=color(clamp(uv+delta,vec2f(0.0),vec2f(1.0)),frame.x);
        }
        c=acc/16.0;
    }
    let gray=dot(c,vec3f(0.2126,0.7152,0.0722));
    c=mix(vec3f(gray),c,surface.y);
    pixels[id.x+id.y*512u]=pack4x8unorm(vec4f(c.bgr,1.0));
}
