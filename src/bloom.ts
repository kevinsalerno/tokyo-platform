// Nine taps per level. Only the first level extracts highlights.
export const bloom=/* wgsl */`
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
override threshold: bool;
fn readTap(uv: vec2f) -> vec3f {
  let rgb = textureSampleLevel(hdr, linearSampler, uv, 0).rgb;
  if (threshold) { return max(min(rgb,vec3f(9))-0.69,vec3f(0)); }
  return rgb;
}
fn diagonal(uv: vec2f, step: vec2f) -> vec3f {
  return readTap(uv+step*0.95)*2.0 + readTap(uv+step*2.16);
}
@fragment fn downsample(v: Vertex) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(hdr));
  var sum = readTap(v.uv)*4.0;
  sum += diagonal(v.uv, vec2f(d.x,-d.y));
  sum += diagonal(v.uv, d);
  sum += diagonal(v.uv, -d);
  sum += diagonal(v.uv, vec2f(-d.x,d.y));
  return vec4f(sum/16.0,1.0);
}
`
