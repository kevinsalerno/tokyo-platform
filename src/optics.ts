import * as T from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { sunDir, summerSun, nose } from './daylight'
import { transit } from './transit'
import { timeFront } from './chronology'
import { bloom } from './bloom'
import { reflectionView } from './water'
import { ripples, waterSSR } from './waterline'
import { gpuReady, uploadCanvases } from './startup'
import { isMobile } from './device'
import type { AgeMaps } from './patina'
import { postProcessor, common, depthReads } from './post'
import { resolveZ, horizon, shafts } from './horizon'
import { temporal } from './temporal'
import { lens } from './lens'
import { shallows } from './shallows'

// 8-sample Halton (2, 3) sub-pixel jitter sequence centered in [-0.5, +0.5] px.
const HALTON:readonly [number,number][]=[
  [.5-1/2, .5-1/3],
  [.5-1/4, .5-2/3],
  [.5-3/4, .5-1/9],
  [.5-1/8, .5-4/9],
  [.5-5/8, .5-7/9],
  [.5-3/8, .5-2/9],
  [.5-7/8, .5-5/9],
  [.5-1/16, .5-8/9],
]

type World={scene:T.Scene,sun:T.DirectionalLight}
export function optics(renderer:WebGPURenderer, camera:T.PerspectiveCamera, current:World, future:World, weather:AgeMaps) {
  const useRG11B10=renderer.hasFeature('rg11b10ufloat-renderable')
  const packed=useRG11B10?'rg11b10ufloat':'rgba16float'
  const frame=new T.RenderTarget(1,1,{type:T.HalfFloatType})
  frame.depthTexture=new T.DepthTexture(1,1,T.FloatType)
  const reflected=reflectionView(weather.bank)
  const post=postProcessor(renderer)
  const {device,create,pipeline,view,target,params,data}=post
  const linear=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'})
  const repeat=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',
    addressModeU:'repeat',addressModeV:'repeat'})
  const compare=device.createSampler({compare:'greater-equal',minFilter:'linear',magFilter:'linear'})
  const sceneReads=common+depthReads
  const film=create(sceneReads+lens,'Film')
  const highlights=create(bloom,'Bloom')
  const filters={
    depth:pipeline(create(common+resolveZ,'Depth'),'linearize','r32float'),
    ao:pipeline(create(sceneReads+horizon,'AO'),'ao','rg16float'),
    shafts:pipeline(create(sceneReads+shafts,'Shafts'),'shafts','rgba16float'),
    water:pipeline(create(sceneReads+shallows,'Water'),'water','rgba16float'),
    traa:pipeline(create(sceneReads+temporal,'TRAA'),'traa',packed),
    first:pipeline(highlights,'downsample',packed,{threshold:1}),
    down:pipeline(highlights,'downsample',packed,{threshold:0}),
    screen:pipeline(film,'film',post.format),
    film:pipeline(film,'film','rgba16float'),
    crossing:pipeline(create(common+timeFront,'Crossing'),'crossing',post.format)
  }
  renderer.initTexture(weather.waves)
  const bank=view(weather.bank), waves=view(weather.waves), erosion=view(weather.erosion)
  const probe=view(future.scene.environment!,'cube')
  const shadows=[current,future].map(w=>view(w.sun.shadow.map!.depthTexture!))

  function bind(width:number,height:number){
    post.clear()
    renderer.initRenderTarget(frame)
    const raw=view(frame.texture)
    const full=(name:string,format:GPUTextureFormat)=>target(name,width,height,format)
    const z=full('Linear depth','r32float')
    const ao=target('AO',Math.ceil(width/2),Math.ceil(height/2),'rg16float')
    const rays=target('Shafts',Math.ceil(width/4),Math.ceil(height/4),'rgba16float')
    const wet=full('Water','rgba16float')
    const history=[full('History A',packed),full('History B',packed)]
    // The transition resets TRAA. Its depth in alpha fits the FP16 histories.
    const films=useRG11B10?[full('Present','rgba16float'),full('Ruins','rgba16float')]:history
    const blur=Array.from({length:5},(_,i)=>target('Bloom '+i,
      Math.max(1,width>>(i+1)),Math.max(1,height>>(i+1)),packed))
    const resolve=filters.depth('depth',z,params,view(frame.depthTexture!))
    const horizonPass=filters.ao('ao',ao,params,z)
    const shaftsPass=shadows.map(s=>filters.shafts('shafts',rays,params,z,s,compare))
    const crossing=filters.crossing('crossing',null,params,...films,erosion,linear,repeat)
    const waterPass=(a:GPUTextureView,b:GPUTextureView)=>filters.water('water',wet,params,z,ao,
      raw,bank,waves,erosion,probe,shadows[1],a,b,linear,repeat,compare)
    // SSR uses no planar buffers. Bind the source view in the unused slots
    // until a planar draw actually needs the two mirror textures.
    const ssr=waterPass(raw,raw)
    let planar:typeof ssr|undefined
    function mirrors(){
      if(!planar){
        renderer.initRenderTarget(reflected.track)
        renderer.initRenderTarget(reflected.puddle)
        planar=waterPass(view(reflected.track.texture),view(reflected.puddle.texture))
      }
      return planar
    }
    const down=blur.slice(1).map((b,i)=>filters.down('bloom'+(i+1),b,blur[i],linear))
    const temporalPass=[raw,wet].map(input=>history.map((h,i)=>
      filters.traa('traa',history[1-i],params,z,input,h,linear)))
    function output(input:GPUTextureView,dest:GPUTextureView|null){
      const first=filters.first('bloom0',blur[0],input,linear)
      const draw=(dest?filters.film:filters.screen)('film',dest,params,z,ao,input,rays,...blur,linear)
      return (encoder:GPUCommandEncoder)=>{
        first(encoder)
        for(const step of down)step(encoder)
        draw(encoder)
      }
    }
    const screen=history.map(h=>output(h,null))
    const transition=[output(raw,films[0]),output(wet,films[1])]
    return (era:number,single:boolean)=>{
      const encoder=post.begin()
      resolve(encoder)
      horizonPass(encoder)
      if(era)(waterSSR.value?ssr:mirrors())(encoder)
      shaftsPass[era](encoder)
      if(single){
        temporalPass[era][taaIndex](encoder)
        taaIndex=1-taaIndex
        screen[taaIndex](encoder)
      }else{
        transition[era](encoder)
        if(era)crossing(encoder)
      }
      post.end(encoder)
    }
  }

  let renderPost:ReturnType<typeof bind>
  let taaIndex=0,taaFrame=0,taaLastEra=-1
  let era=0,time=0
  const previous=new T.Matrix4(),currentVP=new T.Matrix4()
  const screenSun=new T.Vector3(),start=new T.Vector3()
  const sunMat=new T.Matrix3(),camMat=new T.Matrix3()
  const still=new T.Vector4(-1,0,0,0)

  function renderWorld(world:World,single:boolean){
    const after=world===future
    era=after?1:0
    const sun=after?summerSun:sunDir
    const shadow=world.sun.shadow.matrix
    const pe=camera.projectionMatrix.elements
    let jx=0,jy=0
    if(single){
      const [hx,hy]=HALTON[taaFrame++&7]
      jx=hx*2/frame.width
      jy=hy*2/frame.height
    }

    // Three updates matrixWorld during render. Snapshot the pose that produced
    // this frame's depth, with an unjittered projection for history.
    renderer.setRenderTarget(frame)
    pe[8]=jx;pe[9]=jy
    try{
      renderer.render(world.scene,camera)
    }finally{
      pe[8]=0;pe[9]=0
    }
    const inv=camera.projectionMatrixInverse.elements
    currentVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const moved=!currentVP.equals(previous)
    camera.matrixWorld.toArray(data,0)
    previous.toArray(data,16)
    shadow.toArray(data,32)
    const m=sunMat.setFromMatrix4(shadow).multiply(camMat.setFromMatrix4(camera.matrixWorld)).elements
    for(let i=0;i<3;i++){
      data[48+i*4]=m[i*3]
      data[49+i*4]=-m[i*3+1]
      data[50+i*4]=m[i*3+2]
    }
    start.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(shadow)
    start.y=1-start.y
    start.toArray(data,60)
    data[63]=era
    screenSun.copy(sun).transformDirection(camera.matrixWorldInverse).toArray(data,64)
    data[67]=after?1.15:1.08
    const depth=-screenSun.z
    screenSun.applyMatrix4(camera.projectionMatrix).multiplyScalar(.5).addScalar(.5)
    screenSun.z=depth
    screenSun.toArray(data,68)
    data[71]=+single
    sun.toArray(data,72)
    data[75]=+waterSSR.value
    data[79]=+(moved||(!after&&transit.running&&transit.velocity.value!==0))
    data[80]=nose.value
    data[81]=Math.fround(transit.velocity.value)*data[77]
    data[82]=+(!single||taaLastEra!==era)
    data[83]=transit.age.value
    data[84]=inv[0];data[85]=inv[5];data[86]=jx;data[87]=jy
    ;(after?still:transit.field.value).toArray(data,92)
    if(after)for(let i=0;i<ripples.length;i++)ripples[i].toArray(data,96+i*4)
    data[120]=inv[10];data[121]=inv[11];data[122]=inv[14];data[123]=inv[15]
    if(after)reflected.draw(renderer,world.scene,camera,time)
    renderer.setRenderTarget(null)
    renderPost(era,single)
    taaLastEra=single?era:-1
  }

  return {
    resize(w:number,h:number) {
      const maxDpr=isMobile?1.35:1.6
      const pixelBudget=isMobile?1250000:3500000
      const scale=Math.min(maxDpr,window.devicePixelRatio,Math.sqrt(pixelBudget/(w*h)))
      const width=Math.ceil(w*scale), height=Math.ceil(h*scale)
      renderer.setSize(width,height,false)
      if(width===data[88]&&height===data[89])return
      data.set([width,height,1/width,1/height],88)
      frame.setSize(width,height)
      reflected.track.setSize(Math.ceil(width*.75),Math.ceil(height*.75))
      reflected.puddle.setSize(Math.ceil(width*.54),Math.ceil(height*.54))
      renderPost=bind(width,height)
      taaLastEra=-1
    },
    async prepare(progress:(step:number)=>void){
      renderer.setRenderTarget(frame)
      const canvases=uploadCanvases(renderer,current.scene)
      await renderer.compileAsync(current.scene,camera)
      await renderer.compileAsync(future.scene,camera)
      if(!isMobile)await reflected.draw(renderer,future.scene,camera,0,true)
      renderer.setRenderTarget(null)
      await canvases
      progress(1)
      renderWorld(current,false)
      await gpuReady(renderer)
      progress(2)
      renderWorld(future,false)
      previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      await gpuReady(renderer)
      progress(3)
    },
    draw(t:number,motion:number){
      data[76]=t;data[77]=t-time;data[78]=motion
      time=t
      const age=transit.age.value
      if(age===0||age===1)renderWorld(age===0?current:future,true)
      else{
        renderWorld(current,false)
        renderWorld(future,false)
      }
      previous.copy(currentVP)
    }
  }
}
