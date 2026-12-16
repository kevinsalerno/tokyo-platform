// npm run profile -- <output folder under .cache> [--mobile] [--tour] [--motion | --steady]
// Inject the clock, camera controls and pass labels only in this Vite server.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {mkdir,writeFile} from 'node:fs/promises'

const mobile=process.argv.includes('--mobile')
const motion=process.argv.includes('--motion')
const steady=!motion&&process.argv.includes('--steady')
const dir='.cache/'+(process.argv.slice(2).find(a=>!a.startsWith('--'))||'profile')
const plugin={name:'measure',enforce:'pre',transform(src,id){
  if(id.endsWith('/src/optics.ts'))return src.replace('    resize(w:number',`
    get era(){return era?2126:2026},
    targets:new Map([
      [frame,'scene'],[reflected.track,'trackMirror'],[reflected.puddle,'puddleMirror']
    ]),
    resize(w:number`)
  if(id.endsWith('/src/main.ts'))return src
    .replace("import { transit }","import { waterSSR } from './waterline'\nimport { transit }")
    .replace(/^(  const (?:raw|model|ruins|sun|futureSun|train|film|walk)=.+)$/gm,(_,line)=>
      "  performance.mark('"+line.split('=')[0].trim().slice(6)+"')\n"+line)
    .replace('frame(prev)',
      'window.bench={camera,film,renderer,scene,later,transit,train,pollen,leaves,fish,breeze,particles,lift,waterSSR};frame(prev)')
    .replaceAll('requestAnimationFrame(frame)','void 0')
}}
const server=await createServer({plugins:[plugin],server:{host:'127.0.0.1',port:5379,strictPort:true,watch:null,hmr:false}})
const views=[
  ['dusk',0,2.36,10.26,.046,-.036],['garden',1,2.36,10.26,.046,-.036],
  ['water',1,-3.433,8.8,.39,-.274],['crossing',.5,-3.433,6.1,.38,-.14],
  ['train',0,-3.433,6.1,.38,-.14],['track',1,3.1,6.4,-1.3,-.64],
  ['canopy',1,1.45,23.8,2.47,.29],['sign',0,1.14,7.16,.56,.54],
  ['planar',1,-3.433,8.8,.39,-.274]
]
if(process.argv.includes('--tour'))views.push(
  ['west',0,-2.85,-20.54,3.11,-.14],['rear',1,-3.17,-17.32,3.10,-.36],
  ['tiles',0,-3.44,12,-.34,-1.13],['branch',1,3.41,28,-1.82,.79],
  ['steps',1,1.22,-12.8,.95,-.74],['trees',1,-2.41,-44.11,1.83,.22],
  ['east',0,3.32,-47.2,3.07,-.35])
let browser
try{
  await mkdir(dir,{recursive:true})
  await server.listen()
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--enable-unsafe-webgpu']})
  const page=await browser.newPage(mobile
    ?{viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:3}
    :{viewport:{width:1920,height:1080}})
  // Include the last gap before the loading overlay disappears. Measuring
  // just time-to-ready misses a several-second freeze in an otherwise fast boot.
  await page.addInitScript(()=>{
    let last=performance.now()
    let longest=0
    function tick(){
      const now=performance.now()
      longest=Math.max(longest,Math.round(now-last))
      last=now
      if(document.body?.classList.contains('ready'))window.startupGap=longest
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{
    if(m.type()==='error'){errors.push(m.text().slice(0,500));console.error(m.text().slice(0,500))}
    else if(m.type()==='warning')console.log(m.text().slice(0,500))
  })
  await page.goto('http://127.0.0.1:5379/'+(mobile?'?mobile=1&nobc=1':''))
  await page.waitForFunction(()=>window.startupGap!==undefined,null,{timeout:60000})
  const summary=await page.evaluate(()=>{
    const {renderer,scene,later}=window.bench
    const backend=renderer.backend
    if(!backend?.isWebGPUBackend)throw Error('Expected WebGPU backend, got '+(backend?.constructor?.name||'unknown'))
    const adapter=backend.device?.adapterInfo
    const gpu=adapter?[adapter.vendor,adapter.architecture,adapter.device,adapter.description].filter(Boolean).join(' / ')||'WebGPU':'WebGPU'
    const stages=performance.getEntriesByType('mark').map(e=>[e.name,Math.floor(e.startTime)])
    const info={ready:Math.round(performance.now()),maxStartupGapMs:window.startupGap,stages,
      backend:'WebGPU',gpu,timer:backend.device.features.has('timestamp-query'),
      resolution:[renderer.domElement.width,renderer.domElement.height],
      memory:{geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures},
      tex:performance.getEntriesByType('resource').filter(r=>/\.(hdr|jpg|webp|ktx2|bin)$/.test(r.name)).reduce((a,b)=>a+b.decodedBodySize,0)}
    const maps=new Set(),geometry=new Set(),buffers=new Set()
    // Static CPU arrays may have been released. Count each resident GPU
    // buffer once even if several strips or depth draws reference it.
    function countBuffer(a){
      const buffer=backend.get(backend.getBufferAttribute(a))?.buffer
      if(buffer)buffers.add(buffer)
    }
    for(const world of [scene,later]){
      const meshes=[]
      world.traverse(o=>{
        if(!o.isMesh)return
        for(const t of Object.values(o.material))if(t?.isTexture)maps.add(t)
        const g=o.geometry
        geometry.add(g)
        if(o.instanceMatrix)countBuffer(o.instanceMatrix)
        const n=Math.min((g.index||g.attributes.position).count,g.drawRange.count)/3*(o.count??g.instanceCount??1)
        if(n>12000)meshes.push([Math.round(n),o.material.userData.finish||o.material.map?.image?.width||'-',o.material.type])
      })
      info[world===scene?'today':'future']=meshes.sort((a,b)=>b[0]-a[0])
    }
    const data=new Set()
    for(const g of geometry)for(const a of [...Object.values(g.attributes),g.index])if(a){
      data.add(a.array.buffer)
      countBuffer(a)
    }
    info.geometryGPUBytes=Array.from(buffers).reduce((a,b)=>a+b.size,0)
    info.geometryBytes=Array.from(data).reduce((a,b)=>a+b.byteLength,0)
    info.maps=[...maps].map(t=>[t.name||t.image?.src?.split('/').pop(),t.image?.width,t.image?.height,t.format,t.isCompressedTexture?t.mipmaps.reduce((a,b)=>a+b.data.byteLength,0):Math.round(t.image?.width*t.image?.height*16/3)])
    info.mapBytes=info.maps.reduce((a,b)=>a+b[4],0)
    return info
  })
  const {maps,today,future,...totals}=summary
  console.log(totals)
  if(!motion&&!summary.timer)throw Error('This benchmark requires WebGPU timestamp-query')
  // Capture the same simulation time and jitter phase for each view.
  await page.addStyleTag({content:'body > :not(canvas) { display: none !important; }'})
  const results={}
  // Warm all pipelines once, then balance the order of the four timed tours.
  for(let round=0;round<(steady?5:1);round++)for(const shot of (round%2?[...views].reverse():views)){
    await page.evaluate(async([name,age,x,z,yaw,pitch])=>{
      const {camera,film,renderer,transit,train,pollen,leaves,fish,breeze,particles,lift,waterSSR}=window.bench
      waterSSR.value=name!=='planar'
      renderer.backend.trackTimestamp=false
      transit.age.value=age
      window.bench.draw=i=>{
        const t=9.55+i/60
        camera.position.set(x,1.564,z-i*.022)
        camera.rotation.set(pitch,yaw+i*.0017,0,'YXZ')
        camera.updateMatrixWorld()
        train((name==='train'?6.6:1)+i/60)
        lift();breeze.value=t;particles(t)
        if(age){pollen(t);leaves(t);fish(t)}
        film.draw(t,0)
      }
      for(let i=-15;i<=0;i++)window.bench.draw(i)
      await renderer.backend.device.queue.onSubmittedWorkDone()
    },shot)
    if(!steady)await page.locator('canvas').screenshot({path:dir+'/'+shot[0]+'.png'})
    // Preserve continuous jitter, animation and history between captures.
    // Keep readbacks out of the timing run.
    if(motion){
      for(let end=8;end<=32;end+=8){
        await page.evaluate(async([name,end])=>{
          const {renderer,transit,draw}=window.bench
          for(let i=end-7;i<=end;i++){
            if(name==='crossing')transit.age.value=.5+i/80
            draw(i)
          }
          await renderer.backend.device.queue.onSubmittedWorkDone()
        },[shot[0],end])
        await page.locator('canvas').screenshot({path:dir+'/'+shot[0]+'-'+end+'.png'})
      }
      continue
    }
    const metrics=await page.evaluate(async([name])=>{
      const {renderer,film,draw}=window.bench
      const {backend,info}=renderer
      const sync=()=>backend.device.queue.onSubmittedWorkDone()
      // Count over one complete jitter cycle, outside both timed sections.
      const queue=backend.device.queue
      const submit=queue.submit,write=queue.writeBuffer
      let submits=0,writes=0
      queue.submit=function(...args){submits++;return submit.apply(this,args)}
      queue.writeBuffer=function(...args){writes++;return write.apply(this,args)}
      try{
        for(let j=0;j<8;j++)draw(j)
      }finally{
        queue.submit=submit
        queue.writeBuffer=write
      }
      await sync()
      const round=x=>+x.toFixed(5)
      const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
      const percentile=(a,p)=>{
        const sorted=a.slice().sort((x,y)=>x-y)
        const i=(sorted.length-1)*p, lo=Math.floor(i)
        return sorted[lo]+(sorted[Math.ceil(i)]-sorted[lo])*(i-lo)
      }
      info.autoReset=false
      info.reset()
      const frames=40
      const start=performance.now()
      for(let j=0;j<frames;j++)draw(j)
      const cpu=(performance.now()-start)/frames
      await sync()
      const ms=(performance.now()-start)/frames
      const calls=Math.round(info.render.drawCalls/frames),triangles=Math.round(info.render.triangles/frames)

      // Collect the actual query IDs in render order. Keep frameCalls increasing
      // within each batch so repeated targets (including both eras) stay distinct.
      backend.trackTimestamp=true
      await renderer.resolveTimestampsAsync('render')
      const begin=backend.beginRender
      const stamp=backend.initTimestampQuery
      let passes
      // Native post passes share the query pool, but bypass beginRender.
      backend.initTimestampQuery=function(type,uid,descriptor){
        stamp.call(this,type,uid,descriptor)
        if(uid.startsWith('r:post:'))passes.push({
          label:descriptor.label==='crossing'?'crossing':film.era+'.'+descriptor.label,uid,
          calls:info.render.drawCalls,triangles:info.render.triangles})
      }
      backend.beginRender=function(context){
        begin.call(this,context)
        const target=context.renderTarget
        const label=film.targets.get(target)
        if(!label)throw Error('Unknown target in '+name)
        passes.push({label:film.era+'.'+label,uid:this.getTimestampUID(context),
          calls:info.render.drawCalls,triangles:info.render.triangles})
      }
      const samples={},totals=[]
      for(let b=0;b<8;b++){
        info.reset()
        const batch=[]
        for(let i=0;i<8;i++){
          passes=[]
          draw(b*8+i)
          for(let j=0;j<passes.length;j++){
            const next=passes[j+1]
            passes[j].calls=(next?.calls??info.render.drawCalls)-passes[j].calls
            passes[j].triangles=(next?.triangles??info.render.triangles)-passes[j].triangles
          }
          batch.push(passes)
        }
        await renderer.resolveTimestampsAsync('render')
        const used=new Set()
        for(const frame of batch){
          let total=0
          for(const {uid,label} of frame){
            if(used.has(uid)||!backend.timestampQueryPool.render.hasTimestampQuery(uid))throw Error('Bad timestamp '+uid)
            used.add(uid)
            const t=backend.getTimestamp(uid)
            if(!Number.isFinite(t)||t<0)throw Error('Invalid GPU time for '+label)
            const times=samples[label]??=[]
            times.push(t)
            total+=t
          }
          totals.push(total)
        }
      }
      backend.beginRender=begin
      backend.initTimestampQuery=stamp
      backend.trackTimestamp=false
      const gpu=round(percentile(totals,.5))
      if(!gpu)throw Error('No GPU timings for '+name)
      // Means retain contributions from very short or intermittently culled passes.
      const gpuPassMs=Object.fromEntries(Object.entries(samples).map(([k,a])=>[k,{
        median:round(percentile(a,.5)),p95:round(percentile(a,.95)),
        mean:round(mean(a)*a.length/totals.length),count:a.length
      }]))
      return {ms:round(ms),cpu:round(cpu),calls,triangles,gpu,gpuP95:round(percentile(totals,.95)),
        gpuMean:round(mean(totals)),frames:totals.length,gpuPassMs,submit:submits/8,write:writes/8,
        lastFrame:passes.map(({label,calls,triangles})=>({label,calls,triangles}))}
    },shot)
    console.log(shot[0],metrics.gpu,'ms',Object.fromEntries(Object.entries(metrics.gpuPassMs).map(([k,v])=>[k,v.median])))
    if(!steady)results[shot[0]]=metrics
    else if(round>0)(results[shot[0]]??=[]).push(metrics)
  }
  if(errors.length)throw Error(errors.join(', '))
  await writeFile(dir+'/stats.json',JSON.stringify({summary,results},null,2))
}finally{await browser?.close();await server.close()}
