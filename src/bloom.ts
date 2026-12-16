import type * as T from 'three'
import type { WebGPURenderer } from 'three/webgpu'

// The same full-screen triangle and nine taps as the station's film filter.
// Only the first level extracts highlights. All levels keep the HDR format.
const shader=/* wgsl */ `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f
}
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
  let uv = array(vec2f(0,-1), vec2f(0,1), vec2f(2,1))[index];
  return Vertex(vec4f(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv);
}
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

// Reuse Three's render targets and timestamp pool. Only the downsample
// chain uses a native encoder, so all five levels need a single submission.
type BloomBackend={
  device:GPUDevice
  get:(texture:T.Texture)=>{texture:GPUTexture}
  trackTimestamp:boolean
  initTimestampQuery:(type:'render',id:string,pass:GPURenderPassDescriptor)=>void
}

export function bloomPyramid(renderer:WebGPURenderer,levels:T.RenderTarget[],packed:boolean){
  const backend=renderer.backend as unknown as BloomBackend
  const device=backend.device
  const module=device.createShaderModule({code:shader,label:'Bloom'})
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'})
  const format=packed?'rg11b10ufloat':'rgba16float'
  const pipeline=(threshold:number)=>device.createRenderPipeline({
    layout:'auto',vertex:{module,entryPoint:'vertex'},
    fragment:{module,entryPoint:'downsample',targets:[{format}],constants:{threshold}}
  })
  const first=pipeline(1),down=pipeline(0)
  const inputs=new Map<T.RenderTarget,GPUBindGroup>()
  const passes:GPURenderPassDescriptor[]=[]
  let sequence=0
  const view=(target:T.RenderTarget)=>backend.get(target.texture).texture.createView()

  function resize(width:number,height:number){
    inputs.clear()
    passes.length=0
    levels.forEach((target,i)=>{
      target.setSize(Math.max(1,width>>(i+1)),Math.max(1,height>>(i+1)))
      renderer.initRenderTarget(target)
      passes.push({label:'bloom'+i,colorAttachments:[{
        view:view(target),loadOp:'clear',storeOp:'store'
      }]})
    })
  }

  function draw(source:T.RenderTarget){
    const encoder=device.createCommandEncoder({label:'Bloom'})
    for(let i=0;i<levels.length;i++){
      const filter=i===0?first:down
      let group=inputs.get(source)
      if(!group){
        group=device.createBindGroup({layout:filter.getBindGroupLayout(0),entries:[
          {binding:0,resource:view(source)},{binding:1,resource:sampler}
        ]})
        inputs.set(source,group)
      }
      const descriptor=passes[i]
      // Both eras can render in the same animation frame. Give each
      // invocation its own queries, including when profiling is toggled.
      if(backend.trackTimestamp){
        const uid=`r:bloom${i}:${sequence}:f${renderer.info.frame}`
        backend.initTimestampQuery('render',uid,descriptor)
      }else{
        descriptor.timestampWrites=undefined
      }
      const pass=encoder.beginRenderPass(descriptor)
      pass.setPipeline(filter)
      pass.setBindGroup(0,group)
      pass.draw(3)
      pass.end()
      renderer.info.render.drawCalls++
      renderer.info.render.triangles++
      source=levels[i]
    }
    sequence++
    device.queue.submit([encoder.finish()])
  }
  return {resize,draw}
}
