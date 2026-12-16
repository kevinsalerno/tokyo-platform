// R32F view depth is shared by the remaining post-processing passes.
export const resolveZ=/* wgsl */`
// Bind the depth-only aspect as unfilterable float. This also permits
// texel loads on compatibility devices without a comparison sampler.
@group(0) @binding(1) var rawDepth: texture_2d<f32>;
@fragment fn linearize(v: Vertex) -> @location(0) f32 {
  let z=textureLoad(rawDepth,vec2i(v.position.xy),0).x;
  let h=f.inverseZ.xy*z+f.inverseZ.zw;
  return -h.x/h.y;
}
`

export const horizon=/* wgsl */`
fn delta(c: vec2i, base: vec2f, stride: vec2f, p: vec3f, off: vec2f) -> vec3f {
  let coord=clamp(c+vec2i(vec2f(off.x,-off.y)),vec2i(0),vec2i(f.size)-1);
  let z=textureLoad(depth,coord,0).r;
  return vec3f((base+off*stride)*z-p.xy,-p.z-z);
}
fn horizonTap(r: vec3f, n: vec3f) -> f32 {
  let d2=dot(r,r);
  let h=max(0.0,dot(n,r)*inverseSqrt(max(d2,1e-8))-0.075);
  return h*max(0.0,1.0-d2*3.0);
}
@fragment fn ao(v: Vertex) -> @location(0) vec2f {
  let u=flip(v.uv);
  let p=point(u);
  let z=-p.z;
  if(z>40){return vec2f(1,z);}
  let c=pixel(u);
  let base=(u*2-1)*f.scale;
  let stride=f.px*2*f.scale;
  let a=delta(c,base,stride,p,vec2f(1,0));
  let b=-delta(c,base,stride,p,vec2f(-1,0));
  let d=delta(c,base,stride,p,vec2f(0,1));
  let e=-delta(c,base,stride,p,vec2f(0,-1));
  let n=normalize(cross(select(b,a,abs(a.z)<abs(b.z)),select(e,d,abs(d.z)<abs(e.z))));
  let angle=noise(vec2f(v.position.x,ceil(f.size.y*0.5)-v.position.y))*6.283;
  var dir=vec2f(cos(angle),sin(angle));
  let radius=min(128.0,0.38/(z*f.px.y))*(1.0/324.0);
  var occ=0.0;
  // Submit three independent depth reads together. Keep the spiral's
  // original rotation and summation order, including rounding at each tap.
  let turn=mat2x2f(-0.73737,-0.67549,0.67549,-0.73737);
  for(var i=0;i<18;i+=3){
    let t=f32(i)+0.5;
    let r0=delta(c,base,stride,p,round(dir*(1.5+radius*t*t)));
    dir=turn*dir;
    let r1=delta(c,base,stride,p,round(dir*(1.5+radius*(t+1)*(t+1))));
    dir=turn*dir;
    let r2=delta(c,base,stride,p,round(dir*(1.5+radius*(t+2)*(t+2))));
    dir=turn*dir;
    occ+=horizonTap(r0,n);
    occ+=horizonTap(r1,n);
    occ+=horizonTap(r2,n);
  }
  return vec2f(clamp(1.0-occ*0.128,0.34,1.0),z);
}
`

export const shafts=/* wgsl */`
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowSampler: sampler_comparison;
@fragment fn shafts(v: Vertex) -> @location(0) vec4f {
  let p=point(flip(v.uv));
  let len=length(p);
  let d=min(39.0,len);
  let dir=p/max(len,0.0001);
  let stride=(f.viewToSun*dir)*(d/32.0);
  var u=f.sunStart+stride*noise(vec2f(v.position.x,ceil(f.size.y*0.25)-v.position.y));
  var lit=0.0;
  for(var i=0;i<32;i++){
    lit+=textureSampleCompareLevel(shadowMap,shadowSampler,u.xy,u.z);
    u+=stride;
  }
  let phase=1.0/(0.056+max(0.0,1.0-dot(dir,f.sunView)));
  let fog=lit/32.0*d*(0.00052+phase*0.0004);
  return vec4f(mix(vec3f(1,0.557,0.187),vec3f(0.94,0.98,0.89),f.future)*fog,-p.z);
}
`

// Depth-aware reconstruction for half-resolution occlusion and quarter-
// resolution shafts. Keep the four weights and their accumulation order.
function bilateral(name:string,rgb:boolean){
  const [type,color,z,floor,bias,k]=rgb
    ?['vec3f','rgb','a','0.5','0.004','120.0']
    :['f32','r','g','0.15','0.002','180.0']
  return /* wgsl */`
fn ${name}(source: texture_2d<f32>, u: vec2f, z: f32) -> ${type} {
  let size=vec2i(textureDimensions(source));
  let pos=flip(u)*vec2f(size)-0.5;
  let base=vec2i(floor(pos));
  let frac=fract(pos);
  let invZ=1.0/max(z,${floor});
  var sum=${type}(0);
  var w=0.0;
  for(var i=0;i<4;i++){
    let off=vec2i(i&1,i>>1u);
    let s=textureLoad(source,clamp(base+off,vec2i(0),size-1),0);
    let sw=select(1.0-frac,frac,off==vec2i(1));
    let dz=abs(s.${z}-z)*invZ;
    let weight=sw.x*sw.y/(${bias}+dz*dz*${k});
    sum+=s.${color}*weight;
    w+=weight;
  }
  return sum/w;
}
`
}
export const beams=bilateral('beams',true)
export const contact=bilateral('occlusion',false)+/* wgsl */`
@group(0) @binding(2) var aoMap: texture_2d<f32>;
fn contact(c: vec3f,u: vec2f,z: f32) -> vec3f {
  let l=dot(c,vec3f(0.33));
  if(l<1.0 && z<=40.0){return c*mix(occlusion(aoMap,u,z),1.0,smoothstep(0.35,1.0,l));}
  return c;
}
`
