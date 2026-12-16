import * as T from 'three'
import { attribute, positionGeometry } from 'three/tsl'
import type { MeshStandardNodeMaterial } from 'three/webgpu'

// Each tactile tile has 25 identical studs. Retain the original row bounds
// for LOD selection, but cull shorter runs within a row and draw once per LOD.
export function batchStuds(root:T.Group,rows:T.InstancedMesh[]){
  const material=rows[0].material as MeshStandardNodeMaterial
  const count=rows.reduce((n,row)=>n+row.count,0)
  const sources=rows.map(row=>{
    root.remove(row)
    row.computeBoundingBox()
    const runs=[]
    const matrices=row.instanceMatrix.array
    for(let i=0;i<row.count;i+=100){
      const n=Math.min(row.count-i,100)
      const xyz=new Float32Array(n*3)
      for(let j=0;j<n;j++){
        const a=(i+j)*16+12
        xyz[3*j]=matrices[a]
        xyz[3*j+1]=matrices[a+1]
        xyz[3*j+2]=matrices[a+2]
      }
      const box=new T.Box3().setFromArray(xyz).expandByScalar(.014)
      runs.push({box,xyz,level:-1})
    }
    return {box:row.boundingBox!,runs}
  })
  const position=positionGeometry.add(attribute('studOffset','vec3'))
  material.positionNode=position
  material.castShadowPositionNode=position
  const batches=[10,6,4].map(sides=>{
    const shape=new T.CylinderGeometry(.0105,.013,.0055,sides)
    const g=new T.InstancedBufferGeometry()
    g.attributes=shape.attributes
    // CylinderGeometry duplicates the identical center of the cap for
    // every triangle. Reuse its vertex while retaining the triangulation.
    const top=shape.groups[1].start, ix=shape.index!.array
    for(let i=top;i<shape.groups[2].start;i+=3)ix[i+2]=ix[top+2]
    g.setIndex(shape.index)
    const offset=new T.InstancedBufferAttribute(new Float32Array(count*3),3)
    // DynamicDrawUsage forces an upload on every render in Three's WebGPU
    // backend. Keep the CPU array but only upload when pack changes it.
    offset.setUsage(T.StreamDrawUsage)
    g.setAttribute('studOffset',offset)
    const mesh=new T.Mesh(g,material)
    mesh.matrixAutoUpdate=false
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return {mesh,g,offset,top:shape.groups[2].start}
  })

  function pack(startup:boolean){
    for(const {g} of batches)g.instanceCount=0
    for(const {runs} of sources)for(const run of runs){
      const level=startup?0:run.level
      if(level<0)continue
      const {g,offset}=batches[level]
      offset.array.set(run.xyz,g.instanceCount*3)
      g.instanceCount+=run.xyz.length/3
    }
    for(const {g,offset,mesh,top} of batches){
      mesh.visible=g.instanceCount>0
      if(!mesh.visible)continue
      // Only the initial shadow and probe captures need the bottom caps.
      if(!startup)g.setDrawRange(0,top)
      offset.clearUpdateRanges()
      offset.addUpdateRange(0,g.instanceCount*3)
      offset.needsUpdate=true
    }
  }
  pack(true)
  let dirty=true
  return (eye:T.Vector3,scale:number,frustum:T.Frustum,mainView:boolean)=>{
    if(mainView){
      for(const {box,runs} of sources){
        const size=scale/box.distanceToPoint(eye)
        const lod=size>.23?0:size>.077?1:2
        const visible=frustum.intersectsBox(box)
        for(const run of runs){
          const level=visible && frustum.intersectsBox(run.box)?lod:-1
          if(level!==run.level){run.level=level;dirty=true}
        }
      }
      if(dirty){pack(false);dirty=false}
    }
    for(const {g,mesh} of batches)mesh.visible=mainView && g.instanceCount>0
  }
}
