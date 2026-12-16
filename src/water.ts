import * as T from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { reflectionBounds } from './reflectionBounds'
import { trackLevel, puddleLevel, reflectionFloor, waterSSR } from './waterline'
import { StationNodeMaterial } from './materials'

// Each mirror has its own parallax and clipping height. The lower one can
// see the platform retaining wall and the old train's undercarriage.
export function reflectionView(bank:T.DataTexture){
  let bounds:ReturnType<typeof reflectionBounds>|undefined
  type ReflItem={mesh:T.Mesh,base:StationNodeMaterial,refl:StationNodeMaterial,clipped:StationNodeMaterial|null,minY:number}
  let clipCache:{scene:T.Scene,items:ReflItem[],underwater:T.Object3D[]}|undefined
  const mirror=new T.PerspectiveCamera()
  const opts={format:T.RGBAFormat,type:T.HalfFloatType}
  const track=new T.RenderTarget(1,1,opts)
  const puddle=track.clone()
  return {
    track,puddle,
    draw(renderer:WebGPURenderer, scene:T.Scene, camera:T.PerspectiveCamera,time:number,precompile=false){
      if(waterSSR.value && !precompile)return
      const visible=bounds??=reflectionBounds(bank)
      if(!clipCache || clipCache.scene!==scene){
        const items:ReflItem[]=[]
        const underwater:T.Object3D[]=[]
        scene.traverse(o=>{
          if(o.userData.underwater)underwater.push(o)
          else if(o instanceof T.Mesh && o.material instanceof StationNodeMaterial){
            const box=o.geometry.boundingBox
            const swayPad=o.material.userData.organic?.07:0
            const minY=(o instanceof T.InstancedMesh || !box)?-Infinity:box.min.y-swayPad
            const refl=o.material.getReflection(false)
            // Only meshes that can dip below puddleLevel ever need floor clipping.
            const clipped=minY<puddleLevel?o.material.getReflection(true):null
            items.push({mesh:o,base:o.material,refl,clipped,minY})
          }
        })
        clipCache={scene,items,underwater}
      }
      const {items,underwater}=clipCache
      const hidden:T.Object3D[]=[]
      for(const o of underwater){
        if(o.visible){o.visible=false;hidden.push(o)}
      }
      mirror.copy(camera,false)
      mirror.coordinateSystem=camera.coordinateSystem
      ;(mirror as unknown as {_reversedDepth:boolean})._reversedDepth=(camera as unknown as {_reversedDepth:boolean})._reversedDepth
      const q=camera.quaternion
      mirror.quaternion.set(-q.x,q.y,-q.z,q.w)
      function reflectPass(level:number,target:T.RenderTarget){
        mirror.position.y=2*level-camera.position.y
        if(!visible(mirror,target,level,time))return
        reflectionFloor.value=level
        for(const item of items){
          item.mesh.material=(item.clipped && item.minY<level)?item.clipped:item.refl
        }
        renderer.setRenderTarget(target)
        if(precompile)return renderer.compileAsync(scene,mirror)
        renderer.render(scene,mirror)
      }
      function restore(){
        reflectionFloor.value=-1000
        for(const item of items)item.mesh.material=item.base
        for(const o of hidden)o.visible=true
      }
      // Keep each mirror's materials installed while Three yields during
      // compilation. The normal frame path must draw both mirrors synchronously.
      if(precompile){
        return (async()=>{
          await reflectPass(trackLevel,track)
          await reflectPass(puddleLevel,puddle)
        })().finally(restore)
      }
      try{
        reflectPass(trackLevel,track)
        reflectPass(puddleLevel,puddle)
      }finally{
        restore()
      }
    }
  }
}
