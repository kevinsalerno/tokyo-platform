// The front reaches the skyline first. Both films store view depth in alpha
// so rubble and leaves catch the same edge as the intact surfaces.
export const timeFront=/* wgsl */`
@group(0) @binding(1) var present: texture_2d<f32>;
@group(0) @binding(2) var ruins: texture_2d<f32>;
@group(0) @binding(3) var erosion: texture_2d<f32>;
@group(0) @binding(4) var linearSampler: sampler;
@group(0) @binding(5) var repeatSampler: sampler;

@fragment fn crossing(v: Vertex) -> @location(0) vec4f {
  let st=flip(v.uv);
  let a=textureSample(present,linearSampler,flip(st));
  let b=textureSample(ruins,linearSampler,flip(st));
  let u=(st-0.5)*vec2f(1.78,1);
  let terrain=max(0.0,min(a.a,b.a));
  let farField=1.0-exp(terrain*(-0.117));
  let local=textureSample(erosion,repeatSampler,u*0.59+vec2f(f.time*0.04,f.time*0.012)).r;
  let edge=textureSample(erosion,repeatSampler,u*2.8-vec2f(f.time*0.02,f.time*0.1)).r;
  let travel=mix(-0.28,1.31,f.age);
  let span=(1.0-farField)*0.72+length(u)*0.18+(local-0.5)*0.22+(edge-0.5)*0.085+0.045;
  let x=travel-span;
  let weight=smoothstep(-0.145,0.145,x);
  let glow=exp(abs(x)*(-16.0));
  let rim=exp(abs(x)*(-66.0));
  let shift=(0.5-st)*(glow*0.041+rim*0.018)*(local+0.8);
  let before=textureSample(present,linearSampler,flip(st+shift)).rgb;
  let after=textureSample(ruins,linearSampler,flip(st-shift)).rgb;
  var c=mix(before,after,weight);
  c.r=mix(c.r,a.r,glow*0.43*(1.0-weight));
  c.b=mix(c.b,b.b,glow*0.43*weight);
  c+=vec3f(1,0.68,0.27)*(glow*0.41+rim*0.51)*(0.22+edge*0.8);
  c+=vec3f(0.055,0.081,0.093)*sin(f.age*3.141592653589793)*(local+0.65);
  return vec4f(encode(max(c,vec3f(0))),1);
}
`
