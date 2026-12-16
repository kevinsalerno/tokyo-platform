import * as T from 'three'
import { attribute, positionGeometry, wgslFn } from 'three/tsl'
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu'

// Each instance holds five X and five Z centres plus one height.
// Use the source f32 coordinates, even at the far ends of the station.
const perTile=25, stride=11
const studCenter=wgslFn(`
fn studCenter(cell: vec2f, xs: vec4f, zs: vec4f, tail: vec3f) -> vec3f {
  let ij = min(vec2u(cell),vec2u(3));
  return vec3f(select(xs[ij.x],tail.x,cell.x==4.0),tail.y,select(zs[ij.y],tail.z,cell.y==4.0));
}`)

function tileShape(sides:number){
  const shape=new T.CylinderGeometry(.0105,.013,.0055,sides)
  const n=shape.attributes.position.count
  const positions=new Float32Array(n*perTile*3),normals=new Float32Array(n*perTile*3)
  const cells=new Float32Array(n*perTile*2)
  const ix=shape.index!.array
  const count=shape.groups[2].start
  const top=count*perTile
  const indices=new Uint16Array(ix.length*perTile)
  // Reuse the cap centre and put the bottom caps last. Only the initial
  // shadow and environment captures draw those caps.
  for(let i=shape.groups[1].start;i<count;i+=3)ix[i+2]=ix[shape.groups[1].start+2]
  for(let j=0;j<perTile;j++){
    const first=j*n
    positions.set(shape.attributes.position.array,first*3)
    normals.set(shape.attributes.normal.array,first*3)
    for(let k=first;k<first+n;k++){
      cells[k*2]=Math.floor(j/5)
      cells[k*2+1]=j%5
    }
    for(let k=0;k<count;k++)indices[j*count+k]=first+ix[k]
    for(let k=count;k<ix.length;k++)indices[top+j*(ix.length-count)+k-count]=first+ix[k]
  }
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  g.setAttribute('cell',new T.BufferAttribute(cells,2))
  g.setIndex(new T.BufferAttribute(indices,1))
  return {g,top}
}

export function batchStuds(root:T.Group,rows:T.InstancedMesh[]){
  const material=rows[0].material as MeshStandardNodeMaterial
  const count=rows.reduce((n,row)=>n+row.count,0)/perTile
  const sources=rows.map(row=>{
    root.remove(row)
    row.computeBoundingBox()
    const runs=[]
    const matrices=row.instanceMatrix.array
    // deck.ts emits 5x5 grids in X-major order. Keep the original four-tile
    // culling runs and row LODs. Reconstructing centres from a rounded tile
    // origin would shift some silhouettes by a pixel at grazing angles.
    const v=new T.Vector3()
    for(let i=0;i<row.count;i+=4*perTile){
      const n=Math.min((row.count-i)/perTile,4)
      const tiles=new Float32Array(n*stride)
      const box=new T.Box3()
      for(let j=0;j<n;j++){
        const first=(i+j*perTile)*16+12,k=j*stride
        for(let t=0;t<4;t++){
          tiles[k+t]=matrices[first+5*t*16]
          tiles[k+4+t]=matrices[first+t*16+2]
        }
        tiles[k+8]=matrices[first+20*16]
        tiles[k+9]=matrices[first+1]
        tiles[k+10]=matrices[first+4*16+2]
        box.expandByPoint(v.fromArray(matrices,first))
        box.expandByPoint(v.fromArray(matrices,first+24*16))
      }
      box.expandByScalar(.014)
      runs.push({box,tiles,level:-1})
    }
    return {box:row.boundingBox!,runs}
  })
  const center=studCenter(attribute('cell','vec2'),attribute('studX','vec4'),
    attribute('studZ','vec4'),attribute('studOffset','vec3')) as Node<'vec3'>
  const position=positionGeometry.add(center)
  material.positionNode=position
  material.castShadowPositionNode=position
  const batches=[10,6,4].map(sides=>{
    const {g,top}=tileShape(sides)
    // Upload all coordinates together only when a run changes visibility or LOD.
    const offset=new T.InstancedInterleavedBuffer(new Float32Array(count*stride),stride)
    offset.setUsage(T.StreamDrawUsage)
    g.setAttribute('studX',new T.InterleavedBufferAttribute(offset,4,0))
    g.setAttribute('studZ',new T.InterleavedBufferAttribute(offset,4,4))
    g.setAttribute('studOffset',new T.InterleavedBufferAttribute(offset,3,8))
    const mesh=new T.Mesh(g,material)
    mesh.matrixAutoUpdate=false
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return {mesh,g,offset,top}
  })

  function pack(startup:boolean){
    for(const {g} of batches)g.instanceCount=0
    for(const {runs} of sources)for(const run of runs){
      const level=startup?0:run.level
      if(level<0)continue
      const {g,offset}=batches[level]
      offset.array.set(run.tiles,g.instanceCount*stride)
      g.instanceCount+=run.tiles.length/stride
    }
    for(const {g,offset,mesh,top} of batches){
      mesh.visible=g.instanceCount>0
      if(!mesh.visible)continue
      // Only the initial shadow and probe captures need the bottom caps.
      if(!startup)g.setDrawRange(0,top)
      offset.clearUpdateRanges()
      offset.addUpdateRange(0,g.instanceCount*stride)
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
