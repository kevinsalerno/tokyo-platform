import type { Texture } from 'three'
import type { WebGPURenderer } from 'three/webgpu'

// Three owns the scene, shadow maps, canvas and timestamp pool. A single
// native command encoder holds all fullscreen passes for one world.
type Backend={
  device:GPUDevice
  utils:{getPreferredCanvasFormat():GPUTextureFormat}
  getContext():GPUCanvasContext
  get(texture:Texture):{texture:GPUTexture}
  trackTimestamp:boolean
  initTimestampQuery(type:'render',uid:string,descriptor:GPURenderPassDescriptor):void
}

const triangle=/* wgsl */`
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f
}
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
  let uv = array(vec2f(0,-1), vec2f(0,1), vec2f(2,1))[index];
  return Vertex(vec4f(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv);
}
`

export function postProcessor(renderer:WebGPURenderer){
  const backend=renderer.backend as unknown as Backend
  const device=backend.device
  const context=backend.getContext()
  const format=backend.utils.getPreferredCanvasFormat()
  const create=(code:string,label:string)=>device.createShaderModule({code:triangle+code,label})
  const buffers:GPUTexture[]=[]
  let sequence=0
  function target(label:string,width:number,height:number,format:GPUTextureFormat){
    const t=device.createTexture({label,size:[width,height],format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING})
    buffers.push(t)
    return t.createView()
  }
  function clear(){
    for(const t of buffers)t.destroy()
    buffers.length=0
  }

  function pipeline(module:GPUShaderModule,entryPoint:string,format:GPUTextureFormat,constants?:Record<string,number>){
    const filter=device.createRenderPipeline({
      label:entryPoint,layout:'auto',vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint,targets:[{format}],constants}
    })
    const layout=filter.getBindGroupLayout(0)
    // Build the finite set of input/output combinations once per resize.
    return (label:string,view:GPUTextureView|null,...inputs:GPUBindingResource[])=>{
      const group=device.createBindGroup({label,layout,
        entries:inputs.map((resource,binding)=>({resource,binding}))})
      const attachment:GPURenderPassColorAttachment={view:view!,loadOp:'clear',storeOp:'store'}
      const descriptor:GPURenderPassDescriptor={label,colorAttachments:[attachment]}
      return (encoder:GPUCommandEncoder)=>{
        if(!view)attachment.view=context.getCurrentTexture().createView()
        if(backend.trackTimestamp){
          backend.initTimestampQuery('render',`r:post:${label}:${sequence}:f${renderer.info.frame}`,descriptor)
        }else descriptor.timestampWrites=undefined
        const pass=encoder.beginRenderPass(descriptor)
        pass.setPipeline(filter)
        pass.setBindGroup(0,group)
        pass.draw(3)
        pass.end()
        renderer.info.render.drawCalls++
        renderer.info.render.triangles++
      }
    }
  }

  const data=new Float32Array(124)
  const buffer=device.createBuffer({label:'Film',size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  function begin(){
    // Each write precedes its own submission. A crossing reuses the buffer
    // after submitting the first era, never between two pending passes.
    device.queue.writeBuffer(buffer,0,data)
    sequence++
    return device.createCommandEncoder({label:'Post'})
  }
  return {create,format,pipeline,target,clear,data,params:{buffer},begin,device,
    view:(texture:Texture,dimension:GPUTextureViewDimension='2d')=>backend.get(texture).texture.createView({dimension}),
    end:(encoder:GPUCommandEncoder)=>device.queue.submit([encoder.finish()])}
}

// Offsets are in floats. WGSL aligns each column of mat3x3 to four floats.
export const common=/* wgsl */`
struct Frame {
  camera: mat4x4f, previous: mat4x4f, shadow: mat4x4f, // 0, 16, 32
  viewToSun: mat3x3f,                                 // 48
  sunStart: vec3f, future: f32,                        // 60
  sunView: vec3f, exposure: f32,                       // 64
  sunScreen: vec3f, singleEra: f32,                    // 68
  sun: vec3f, ssr: f32,                               // 72
  time: f32, dt: f32, motion: f32, moving: f32,        // 76
  nose: f32, travel: f32, reset: f32, age: f32,        // 80
  scale: vec2f, jitter: vec2f,                         // 84
  size: vec2f, px: vec2f,                              // 88
  transit: vec4f,                                      // 92
  steps: array<vec4f,6>,                               // 96
  inverseZ: vec4f,                                     // 120
}
@group(0) @binding(0) var<uniform> f: Frame;
fn flip(u: vec2f) -> vec2f { return vec2f(u.x, 1.0-u.y); }
fn noise(p: vec2f) -> f32 {
  return fract(fract(dot(p,vec2f(0.06711056,0.00583715)))*52.9829189);
}
fn encode(rgb: vec3f) -> vec3f {
  return select(pow(rgb,vec3f(0.41666))*1.055-0.055,rgb*12.92,rgb<=vec3f(0.0031308));
}
`

export const depthReads=/* wgsl */`
@group(0) @binding(1) var depth: texture_2d<f32>;
fn pixel(u: vec2f) -> vec2i {
  return vec2i(clamp(floor(flip(u)*f.size),vec2f(0),f.size-1.0));
}
fn readZ(u: vec2f) -> f32 { return textureLoad(depth,pixel(u),0).r; }
// Projection [8,9] multiplies view Z, while clip W is -Z. The depth
// texture's optical center therefore shifts by minus half the NDC jitter.
fn sceneCenter() -> vec2f { return vec2f(0.5)-f.jitter*0.5; }
fn viewRay(u: vec2f) -> vec2f { return (u-sceneCenter())*2.0*f.scale; }
fn point(u: vec2f) -> vec3f {
  let z=readZ(u);
  return vec3f(viewRay(u)*z,-z);
}
`
