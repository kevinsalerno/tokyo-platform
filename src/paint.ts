import { DataTexture, FloatType, RGBAFormat } from 'three'
import { attribute, int, ivec2, round, textureLoad, varying, wgslFn } from 'three/tsl'

// The fourth SNORM16 lane of the normal carries the paint index. Every
// triangle has a single tint, including the original paint beneath the water.
export function readPaint(palette:number[],future:boolean){
  const values=new Float32Array(palette.length/5*8)
  for(let i=0,j=0;i<palette.length;i+=5,j+=8){
    const r=palette[i],g=palette[i+1],b=palette[i+2]
    const gray=(r*.26+g*.6+b*.14)*.43
    const fade=(x:number)=>Math.max(.001,x*.57+gray)**.84
    values.set([r,g,b,palette[i+3],fade(r)*.89,fade(g)*.93,fade(b)*.887,palette[i+4]],j)
  }
  const table=new DataTexture(values,2,values.length/8,RGBAFormat,FloatType)
  table.needsUpdate=true
  const id=int(round(attribute('normal','vec4').w.mul(32767)))
  // Keep the original vertex interpolation for the glossy train. In the
  // overgrown scene only visible fragments need to read the two swatches.
  const i=future?varying(id):id
  const sample=(x:number)=>{
    const value=textureLoad(table,ivec2(x,i))
    return future?value:varying(value)
  }
  return {base:sample(0),finish:sample(1)}
}

// Share the half vector and the two Fresnel factors between the diffuse
// coating and the GGX lobe. Preserve the station's dielectric F0 of 0.04.
export const paintLobes=wgslFn(`
fn paintLobes(n: vec3f, v: vec3f, l: vec3f, nl: f32, r: f32, f0: vec3f) -> vec4f {
  let h = normalize(l + v);
  let vh = saturate(dot(v, h));
  let nv = saturate(dot(n, v));
  let nh = saturate(dot(n, h));
  let f = exp2((vh * -5.55473 - 6.98316) * vh);
  let alpha = r * r;
  let a2 = alpha * alpha;
  let k = 1.0 - a2;
  let gv = nl * sqrt(a2 + k * (nv * nv));
  let gl = nv * sqrt(a2 + k * (nl * nl));
  let visibility = 0.5 / max(gv + gl, 0.000001);
  let denom = 1.0 - (nh * nh) * k;
  let distribution = (a2 / (denom * denom)) * 0.3183098861837907;
  let spec = (f0 * (1.0 - f) + f) * visibility * distribution;
  return vec4f(spec, 1.0 - (0.04 * (1.0 - f) + f));
}`)

// Per-fragment wear on the 2026 station and train. Keep the three
// texture reads on the same projected UVs, including train-local Z.
export const paintWear=wgslFn(`
fn paintWear(rgb: vec3f, r: f32, m: f32, y: f32, fine: f32, stains: f32, cracks: f32) -> vec4f {
  let base = 1.0 - smoothstep(0.018, 0.51, abs(y));
  let patina = clamp(0.86 + min(0.31, fine)*0.84 + (stains-0.11)*0.66, 0.54, 1.23);
  let pits = smoothstep(0.21, 0.52, fine*1.2 + stains*0.3);
  let worn = rgb * (patina * (0.74 + cracks*0.26)) * (1.0 - base * (0.14 + stains*0.46));
  let tint = mix(worn, vec3f(0.106, 0.056, 0.027), pits*0.4*(1.0 - m*0.6));
  return vec4f(tint, clamp(r + pits*0.25 + (1.0-cracks)*0.22, 0.08, 0.98));
}`)
