import { reveal,collapse } from './transit'
import { reproject } from './temporal'
import { beams,contact } from './horizon'

export const lens=reproject+contact+beams+/* wgsl */`
@group(0) @binding(3) var hdr: texture_2d<f32>;
@group(0) @binding(4) var rays: texture_2d<f32>;
@group(0) @binding(5) var blur0: texture_2d<f32>;
@group(0) @binding(6) var blur1: texture_2d<f32>;
@group(0) @binding(7) var blur2: texture_2d<f32>;
@group(0) @binding(8) var blur3: texture_2d<f32>;
@group(0) @binding(9) var blur4: texture_2d<f32>;
@group(0) @binding(10) var linearSampler: sampler;

fn expose(u: vec2f,p: vec3f,c: vec3f) -> vec3f {
  let old=previousClip(p);
  let velocity=u-(old.xy/old.w*0.5+sceneCenter());
  var smear=velocity*min(0.72,0.006/max(0.001,f.dt));
  let extent=length(smear/f.px);
  if(extent>=1 && old.w>=0.01){
    smear*=min(1.0,11.0/extent);
    var sum=vec3f(0);
    var total=0.0;
    let invZ=1.0/(-p.z);
    for(var i=0;i<7;i++){
      let q=u+smear*((f32(i)-3.0)*0.16667);
      let w=1.0-smoothstep(0.01,0.15,abs(readZ(q)*invZ-1.0));
      sum+=textureSampleLevel(hdr,linearSampler,flip(q),0).rgb*w;
      total+=w;
    }
    return mix(c,sum/max(total,1.0),smoothstep(1.0,3.5,extent)*0.76);
  }
  return c;
}

fn sunlight(u: vec2f) -> vec3f {
  let sun=f.sunScreen.xy;
  if(f.sunScreen.z<0.01 || any(abs(sun-0.5)>vec2f(0.49))){return vec3f(0);}
  var amount=0.0;
  ${Array.from({length:5},(_,i)=>
    `amount+=step(392.0,readZ(sun+vec2f(${Math.cos(i*1.257)*.004},${Math.sin(i*1.257)*.004})))*0.2;`).join('\n  ')}
  let r=(u-sun)*vec2f(f.px.y/f.px.x,1);
  let l=length(r);
  let star=pow(abs(cos(atan2(r.y,r.x)*5.0+0.325)),68.0)*exp(l*(-47.0));
  let g=length(u-0.5+(sun-0.5)*0.64);
  let ring=smoothstep(0.048,0.072,g)*(1.0-smoothstep(0.072,0.085,g));
  let halo=vec3f(1,0.462,0.104)*(exp(l*(-4.9))*0.128+exp(l*(-24.0))*0.52)+vec3f(1,0.77,0.47)*star*3.4;
  return (halo+vec3f(0.002,0.003,0.001)*ring)*amount;
}
fn shoulder(color: vec3f) -> vec3f {
  let base=max(color-0.004,vec3f(0));
  let y=dot(base,vec3f(0.24,0.68,0.08));
  let x=mix(base,vec3f(y),smoothstep(1.0,4.0,y)*0.09);
  return saturate(x*(x*2.46+0.04)/(x*(x*2.43+0.76)+0.147));
}

@fragment fn film(v: Vertex) -> @location(0) vec4f {
  let lens=flip(v.uv)*2.0-1.0;
  let r2=dot(lens,lens);
  let warped=lens*(0.935+r2*0.032);
  var u=warped*0.5+0.5;
  var ca=warped*r2*(0.00037+f.motion*0.00014);
  let night=f.transit.y;
  let eclipse=f.transit.z;
  var pulse=0.0;
  if(f.transit.x>0.0){
    let beat=f.transit.x-${reveal};
    let age=select(beat,f.transit.x-${collapse},beat>6.0);
    let source=select(vec2f(0.5),clamp(f.sunScreen.xy,vec2f(-0.3),vec2f(1.3)),f.sunScreen.z>0.04);
    let radial=u-source;
    let r=length(radial*vec2f(f.px.y/f.px.x,1));
    let wave=(r-age*2.76)*11.0;
    pulse=smoothstep(-0.16,0.012,age)*exp(max(0.0,age)*(-6.8));
    let shell=exp(-abs(wave))*smoothstep(-0.04,0.06,age)*(1.0-smoothstep(0.27,0.82,age));
    u+=radial*shell*0.024+lens*pulse*0.011-lens*eclipse*0.008;
    ca+=radial*shell*0.008+lens*pulse*0.003;
  }
  let uv=flip(u);
  let mid=textureSampleLevel(hdr,linearSampler,uv,0);
  var c=vec3f(textureSampleLevel(hdr,linearSampler,flip(u+ca),0).r,mid.g,
              textureSampleLevel(hdr,linearSampler,flip(u-ca),0).b);
  let p=point(u);
  if(f.moving>0.5){c=expose(u,p,c);}
  if(f.future<0.5){c=contact(c,u,-p.z);}
  let flare=textureSampleLevel(blur0,linearSampler,uv,0).rgb*0.25+
            textureSampleLevel(blur1,linearSampler,uv,0).rgb*0.23+
            textureSampleLevel(blur2,linearSampler,uv,0).rgb*0.22+
            textureSampleLevel(blur3,linearSampler,uv,0).rgb*0.30+
            textureSampleLevel(blur4,linearSampler,uv,0).rgb*0.35;
  var mask=0.0;
  if(night>0){
    let view=normalize((f.camera*vec4f(p,0)).xyz);
    let center=normalize(f.sun+vec3f(0.041,0.061,0.03)*eclipse);
    mask=night*(1.0-smoothstep(0.099,0.143,length(view-center)/max(0.001,eclipse)));
  }
  let gain=0.105+night*0.046-f.future*0.042;
  let tint=mix(vec3f(1.0-f.future*0.18),vec3f(0.42,0.17,0.074)*eclipse,night);
  c+=(1.0-mask*0.94)*(flare*gain+beams(rays,u,-p.z)*tint);
  c+=(1.0-night)*sunlight(u)*mix(vec3f(1),vec3f(0.71,1.26,2.1),f.future)+vec3f(0.19,0.154,0.102)*pulse;
  c*=1.0-(0.204-f.future*0.095)*r2;
  var tone=shoulder(c*f.exposure);
  let luma=dot(tone,vec3f(0.23,0.69,0.08));
  tone=mix(vec3f(luma),tone,mix(0.868,1.086,f.future));
  tone*=mix(vec3f(1),mix(vec3f(0.78,0.996,1.17),vec3f(1.014,1.005,0.978),smoothstep(0.03,0.55,luma)),f.future);
  tone+=(vec3f(0.0015,0.006,0.012)+vec3f(0.006,0.012,0.013)*f.future)*(1.0-smoothstep(0.0,0.32,luma));
  var rgb=max(tone,vec3f(0));
  // The travelling front follows the scene depth at the warped pixel,
  // including surfaces below water. A filtered depth shifts the front.
  var z=max(1.0,-p.z);
  if(f.singleEra>0.5){rgb=encode(rgb);z=1.0;}
  let grain=noise(vec2f(v.position.x,f.size.y-v.position.y)+fract(f.time*13.0)*243.0)-0.5;
  return vec4f(rgb+grain*(0.025-luma*0.012-f.future*0.009),z);
}
`
