import { trainLength } from './daylight'

// Reproject the train in its moving frame, even as the station clock stops.
export const reproject=/* wgsl */`
fn previousClip(p: vec3f) -> vec4f {
  var world=(f.camera*vec4f(p,1)).xyz;
  if(f.future<0.5 && abs(world.x+5.99)<1.55 && world.z<f.nose &&
     world.z>f.nose-${trainLength}.0 && world.y> -0.9 && world.y<3.99){
    world.z-=f.travel;
  }
  return f.previous*vec4f(world,1);
}
`

export const temporal=reproject+/* wgsl */`
@group(0) @binding(2) var current: texture_2d<f32>;
@group(0) @binding(3) var history: texture_2d<f32>;
@group(0) @binding(4) var linearSampler: sampler;

fn compressColor(c: vec3f) -> vec3f {
  let x=c/(1.0+max(dot(c,vec3f(0.2126,0.7152,0.0722)),0.0));
  let co=x.r-x.b;
  let t=x.b+co*0.5;
  let cg=x.g-t;
  return vec3f(t+cg*0.5,co,cg);
}
fn expandColor(c: vec3f) -> vec3f {
  let t=c.x-c.z*0.5;
  let b=t-c.y*0.5;
  let x=max(vec3f(b+c.y,t+c.z,b),vec3f(0));
  return x/max(1.0-dot(x,vec3f(0.2126,0.7152,0.0722)),0.001);
}
fn hist(uv: vec2f) -> vec3f {
  return textureSampleLevel(history,linearSampler,uv,0).rgb;
}
fn catmullRom(uv: vec2f) -> vec3f {
  let pos=uv*f.size;
  let tc=floor(pos-0.5)+0.5;
  let a=pos-tc;
  let a2=a*a;
  let a3=a2*a;
  let w0=a2-a3*0.5-a*0.5;
  let w1=a3*1.5-a2*2.5+1.0;
  let w3=a3*0.5-a*0.5;
  let w2=1.0-w0-w1-w3;
  let w=w1+w2;
  let lo=(tc-1.0)*f.px;
  let hi=(tc+2.0)*f.px;
  let mid=(tc+w2/w)*f.px;
  let s0=hist(vec2f(mid.x,lo.y))*(w.x*w0.y);
  let s1=hist(vec2f(lo.x,mid.y))*(w0.x*w.y);
  let s2=hist(mid)*(w.x*w.y);
  let s3=hist(vec2f(hi.x,mid.y))*(w3.x*w.y);
  let s4=hist(vec2f(mid.x,hi.y))*(w.x*w3.y);
  let total=w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y;
  return max((s0+s1+s2+s3+s4)/total,vec3f(0));
}
fn loadCurrent(c: vec2i) -> vec3f {
  return textureLoad(current,c,0).rgb;
}
@fragment fn traa(v: Vertex) -> @location(0) vec4f {
  let u=flip(v.uv);
  let center=pixel(u);
  let raw=loadCurrent(center);
  if(f.reset>0.5){return vec4f(raw,1);}
  var m1=vec3f(0);
  var m2=vec3f(0);
  var best=1e9;
  var offset=vec2f(0);
  for(var y= -1;y<=1;y++){
    for(var x= -1;x<=1;x++){
      let c=clamp(center+vec2i(x,y),vec2i(0),vec2i(f.size)-1);
      let z=textureLoad(depth,c,0).r;
      if(z<best){best=z;offset=vec2f(f32(x),f32(-y));}
      let col=compressColor(loadCurrent(c));
      m1+=col;
      m2+=col*col;
    }
  }
  let mean=m1/9.0;
  let width=pow(max(m2/9.0-mean*mean,vec3f(0)),vec3f(0.5))*1.25;
  let dilated=u+offset*f.px;
  let p=vec3f((dilated*2.0-1.0-f.jitter)*f.scale*best,-best);
  let old=previousClip(p);
  let velocity=dilated-f.jitter*0.5-(old.xy/max(old.w,0.0001)*0.5+0.5);
  let uv=u-velocity;
  if(old.w>0.01 && all(uv>vec2f(0)) && all(uv<vec2f(1))){
    let h=clamp(compressColor(catmullRom(flip(uv))),mean-width,mean+width);
    let weight=mix(0.08,0.22,clamp(length(velocity/f.px)*0.25,0.0,1.0));
    return vec4f(expandColor(mix(h,compressColor(raw),weight)),1);
  }
  return vec4f(raw,1);
}
`
