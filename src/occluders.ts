import * as T from 'three'
import { MeshBasicNodeMaterial, type MeshStandardNodeMaterial } from 'three/webgpu'
import { positionWorld } from 'three/tsl'
import { reflectionFloor } from './waterline'

// Prime early Z in the existing scene pass with one position-only draw.
// Copy actual triangles, never boxes: gaps in the roof, rails and gates matter.
export function stationOccluders(root:T.Group,train=false){
  // The train moves in its own frame. Wide body panels hide the interior,
  // while the station benefits from smaller faces down to 0.05 m².
  const minArea=train ? .15 : .05
  const minCrossSq=4*minArea*minArea
  const positions:number[]=[]
  const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3()
  for(const mesh of root.children){
    if(!(mesh instanceof T.Mesh) || mesh instanceof T.InstancedMesh || !mesh.visible)continue
    const m=mesh.material
    if(m.side!==T.FrontSide || m.transparent || !m.depthWrite || m.alphaTest ||
       m.polygonOffset || m.positionNode || m.userData.organic)continue
    const g=mesh.geometry as T.BufferGeometry
    if(!g.index)continue
    const p=g.attributes.position.array, ix=g.index.array
    for(let i=0;i<ix.length;i+=3){
      const j=ix[i]*3, k=ix[i+1]*3, l=ix[i+2]*3
      a.fromArray(p,j)
      // Small details and distant buildings cost more to submit than they save.
      if(!train&&(Math.abs(a.x)>16 || Math.abs(a.z)>80))continue
      b.fromArray(p,k).sub(a)
      c.fromArray(p,l).sub(a)
      if(b.cross(c).lengthSq()<minCrossSq)continue
      positions.push(a.x,a.y,a.z,p[k],p[k+1],p[k+2],p[l],p[l+1],p[l+2])
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  const depth=new T.Mesh(geometry,new MeshBasicNodeMaterial({fog:false,colorWrite:false}))
  depth.renderOrder=-10
  depth.matrixAutoUpdate=false
  depth.visible=false
  return depth
}

// Draw a cheap cutout first. Only the nearest leaf at each pixel needs the
// two-sided probe lookup, shadow filter, transmission and specular lighting.
export function leafCoverage(root:T.Group, meshes:T.Mesh[]){
  const cuts=new Map<MeshStandardNodeMaterial,MeshBasicNodeMaterial>()
  const pairs:{mesh:T.Mesh,depth:T.Mesh}[]=[]
  for(const mesh of meshes){
    const m=mesh.material as MeshStandardNodeMaterial
    if(!m.userData.sway || !m.alphaTest || !m.map)continue
    let cut=cuts.get(m)
    if(!cut){
      cut=new MeshBasicNodeMaterial({
        map:m.map,alphaTest:m.alphaTest,side:m.side,colorWrite:false,fog:false
      })
      cut.positionNode=m.positionNode
      cut.maskNode=positionWorld.y.greaterThanEqual(reflectionFloor)
      cuts.set(m,cut)
    }
    // Share the geometry so each camera's draw range is exactly the same.
    const depth=new T.Mesh(mesh.geometry,cut)
    depth.visible=false
    depth.frustumCulled=false
    // Prime the leaf silhouettes immediately after the solid occluders.
    // The ground, buildings and river plants behind them can skip lighting.
    depth.renderOrder=-6
    depth.matrixAutoUpdate=false
    root.add(depth)
    pairs.push({mesh,depth})
  }
  // Called after the startup captures and after mirror material selection.
  // Retain the alpha test in the color draw for coincident leaf surfaces.
  return ()=>{
    for(const {mesh,depth} of pairs){
      depth.visible=mesh.visible
      mesh.renderOrder=5
      const m=mesh.material as T.Material
      m.depthFunc=T.EqualDepth
      m.depthWrite=false
    }
  }
}
