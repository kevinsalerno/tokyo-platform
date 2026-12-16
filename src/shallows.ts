import { contact } from './horizon'
import { ssr } from './ssr'
import { trackLevel,puddleLevel,waterExtinction } from './waterline'

export const shallows=contact+ssr+/* wgsl */`
@group(0) @binding(3) var dry: texture_2d<f32>;
@group(0) @binding(4) var bank: texture_2d<f32>;
@group(0) @binding(5) var waves: texture_2d<f32>;
@group(0) @binding(6) var erosion: texture_2d<f32>;
@group(0) @binding(7) var probe: texture_cube<f32>;
@group(0) @binding(8) var shadowMap: texture_depth_2d;
@group(0) @binding(9) var track: texture_2d<f32>;
@group(0) @binding(10) var puddle: texture_2d<f32>;
@group(0) @binding(11) var linearSampler: sampler;
@group(0) @binding(12) var repeatSampler: sampler;
@group(0) @binding(13) var shadowSampler: sampler_comparison;

fn ring(d: vec2f,age: f32,speed: f32) -> vec2f {
  let r=length(d);
  let u=r-age*speed;
  let band=exp(abs(u)*(-11.0))+exp(abs(u+0.19)*(-6.0))*0.44;
  let wave=cos(u*59.0)*band*smoothstep(0.0,0.09,age)*(1.0-smoothstep(0.17,1.68,age));
  return d*wave/max(r,0.014);
}
fn slopeAt(p: vec2f,flooded: bool) -> vec2f {
  let drift=vec2f(0.028,-0.052)*f.time;
  let a=textureSampleLevel(waves,repeatSampler,p*vec2f(0.33,0.51)+drift,0).rg-0.5;
  let b=textureSampleLevel(waves,repeatSampler,p.yx*vec2f(0.61,0.38)-drift*0.77,0).gr-0.5;
  let c=textureSampleLevel(waves,repeatSampler,p*vec2f(1.64,2.1)+drift*1.62,0).rg-0.5;
  var slope=(a*0.047+b*0.031+c*0.015)*select(0.33,1.0,flooded);
  let cell=floor(p*0.48);
  let seed=noise(cell);
  let t=f.time+seed*24.0;
  let origin=(cell+0.3+vec2f(seed,noise(cell+16.0))*0.4)/0.48;
  slope+=ring(p-origin,t-4.8*floor(t/4.8),0.47)*0.023;
  if(!flooded){
    for(var i=0;i<6;i++){
      let s=f.steps[i];
      let age=f.time-s.z;
      if(age<1.68){slope+=ring(p-s.xy,age,0.9)*0.13;}
    }
  }
  return slope;
}
fn caustic(p: vec2f) -> f32 {
  let drift=vec2f(0.019,-0.031)*f.time;
  let uv=p*0.446;
  let a=textureSampleLevel(waves,repeatSampler,uv+drift,0).b;
  let b=textureSampleLevel(waves,repeatSampler,uv.yx*1.38-drift*0.81,0).b;
  return a*b*1.8+(a+b)*0.54;
}
fn projectView(v: vec3f,center: vec2f) -> vec2f {
  return v.xy*(vec2f(0.5)/f.scale)/max(-v.z,0.001)+center;
}
fn sunAt(p: vec3f) -> f32 {
  let sc=f.shadow*vec4f(p,1);
  return textureSampleCompareLevel(shadowMap,shadowSampler,flip(sc.xy),sc.z);
}
fn reflection(start: vec3f,r: vec3f,inv: mat3x3f,flooded: bool) -> vec3f {
  if(f.ssr<0.5){
    // Planar mirrors use the unjittered camera.
    let uv=projectView(inv*(r*vec3f(1,-1,1)),vec2f(0.5));
    if(flooded){return textureSampleLevel(track,linearSampler,uv,0).rgb;}
    return textureSampleLevel(puddle,linearSampler,uv,0).rgb;
  }
  var h=vec3f(0);
  var color=vec3f(0);
  if(r.y>0.0){
    h=traceWater(start,inv*r,vec2f(0.5)/f.scale);
    if(h.z>0.0){color=textureSampleLevel(dry,linearSampler,flip(h.xy),0).rgb;}
  }
  if(h.z>=1.0){return color;}
  let env=textureSampleLevel(probe,linearSampler,vec3f(-r.x,r.yz),0.95).rgb;
  return mix(env,color,h.z);
}

@fragment fn water(v: Vertex) -> @location(0) vec4f {
  let st=flip(v.uv);
  let p=point(st);
  let rot=mat3x3f(f.camera[0].xyz,f.camera[1].xyz,f.camera[2].xyz);
  let inv=transpose(rot);
  let delta=rot*p;
  let eye=f.camera[3].xyz;
  let bottom=eye+delta;
  let flooded=bottom.y<${trackLevel};
  let level=select(${puddleLevel},${trackLevel},flooded);
  let d=(level-eye.y)/min(delta.y,-0.0001);
  let hit=eye+delta*d;
  let loc=abs(hit.xz);
  let stairs=loc.x<0.96 && hit.z< -12 && hit.z> -19.5;
  let channel=loc.x<8.35 && loc.y<177 && (loc.x>4.25 || loc.y>54 || stairs);
  let pool=bottom.y<level && bottom.y> -0.014 && loc.x<4.25 && loc.y<54;
  var wet=select(0.0,1.0,flooded && channel);
  if(!flooded && pool){
    let margin=(textureSampleLevel(bank,linearSampler,hit.xz/vec2f(8.5,108)+0.5,0).r-0.5)*1.244;
    wet=smoothstep(-0.018,0.026,margin);
  }
  var uv=st;
  var z=-p.z;
  var ray=vec3f(0);
  var dist=0.0;
  var n=vec3f(0,1,0);
  var refracted=vec3f(0,-1,0);
  var bedPoint=bottom;
  if(wet>0){
    ray=normalize(delta);
    dist=length(eye-hit);
    let slope=slopeAt(hit.xz,flooded)*(1.0-smoothstep(6.0,25.0,dist)*0.83);
    n=normalize(vec3f(slope.x,1,slope.y));
    if(flooded){
      // Reject refracted lookups that cross the waterline.
      refracted=refract(ray,n,0.751);
      let path=0.69/max(-refracted.y,0.3);
      let bent=mix(st,projectView(inv*(hit+refracted*path-eye),sceneCenter()),0.24)+slope*0.116;
      let candidate=point(bent);
      let world=eye+rot*candidate;
      if(all(bent>vec2f(0.001)) && all(bent<vec2f(0.999)) && world.y<level && abs(world.x)<=8.36){
        uv=bent;
        z=-candidate.z;
        bedPoint=world;
      }
    }
  }
  let base=contact(textureSampleLevel(dry,linearSampler,flip(uv),0).rgb,uv,z);
  if(wet<=0){return vec4f(base,max(1.0,-p.z));}
  let r=reflect(ray,n);
  let refl=reflection(p*d,r,inv,flooded);
  let fresnel=0.024+pow(1.0-saturate(dot(n,-ray)),4.7)*0.957;
  let sun=sunAt(hit+vec3f(0,0.019,0));
  var color=vec3f(0);
  if(flooded){
    let h=clamp(level-bedPoint.y,0.0,2.0);
    let ct=caustic(bedPoint.xz+f.sun.xz*h*0.72);
    let lit=sunAt(bedPoint+vec3f(0,0.045,0));
    let shimmer=min(2.6,ct*1.43)*lit*smoothstep(0.0,0.34,h);
    let bed=base*(0.93+shimmer);
    let trans=exp(-vec3f(${waterExtinction.toArray()})*h/max(-refracted.y,0.3));
    let tint=textureSampleLevel(erosion,repeatSampler,hit.xz*0.123,0).r;
    let scatter=mix(vec3f(0.009,0.153,0.205),vec3f(0.016,0.47,0.54),sun)*
                mix(vec3f(0.86,1.17,0.83),vec3f(0.81,0.82,1.17),tint);
    let transmitted=bed*trans+scatter*(1.0-trans)*(0.74+shimmer*0.49);
    color=mix(transmitted,refl*vec3f(0.88,0.99,1.04),min(0.94,0.047+fresnel*0.86));
  }else{
    let poolColor=mix(base*vec3f(0.53,0.59,0.61),refl,min(0.96,0.25+fresnel*0.95));
    color=mix(base,poolColor,wet);
  }
  let spec=max(dot(r,f.sun),0.0);
  color+=vec3f(1,0.99,0.91)*sun*wet*(pow(spec,1860.0)*17.0+pow(spec,140.0)*0.67);
  color=mix(color,vec3f(0.255,0.529,0.83),1.0-exp(dist*dist*(-0.000045)));
  return vec4f(color,max(1.0,-p.z*d));
}
`
