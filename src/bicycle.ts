import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, box, label, paint, rod, slab } from './parts'
import { group, rect, txt } from './stationArt'

// A step-through electric mamachari, built facing +X with the ground at
// y=0. The same builder parks the plain bicycles in the racks (where the
// batcher merges them into the station) and builds the player's delivery
// bicycle, whose steering, wheels and stand have to keep moving.
export const bikeGeometry = {
  wheelRadius:.345, rearX:-.54, frontX:.54,
  bracket:new T.Vector3(-.06,.30,0),
  saddle:new T.Vector3(-.31,.93,0),
  gripX:.245, gripY:1.095, gripZ:.275,
  crank:.17,
}

const tyre=paint(0x232323,.82,.02)
const alloy=paint(0xb9bcba,.3,.78)
const steel=paint(0x666a68,.45,.65)
const dark=paint(0x2c2e2d,.6,.25)
const rubber=paint(0x1e1f1f,.78,.02)
const cream=paint(0xd8d2c2,.6,.05)
const red=paint(0xb42318,.35,.1, .6)

// Merge a finished sub-assembly into one mesh per material. The player's
// bicycle cannot go through batchScene, and two hundred spokes and rods
// would otherwise be two hundred draw calls of their own.
export function collapse(root:T.Group) {
  root.updateMatrixWorld(true)
  const inverse=root.matrixWorld.clone().invert()
  const byMaterial=new Map<T.Material,T.BufferGeometry[]>()
  const meshes:T.Mesh[]=[]
  root.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o)})
  for(const mesh of meshes) {
    const geo=mesh.geometry.clone()
    for(const name of Object.keys(geo.attributes))
      if(!['position','normal','uv'].includes(name))geo.deleteAttribute(name)
    if(!geo.attributes.uv)
      geo.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*2),2))
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld))
    const material=mesh.material as T.Material
    if(!byMaterial.has(material))byMaterial.set(material,[])
    byMaterial.get(material)!.push(geo.index?geo.toNonIndexed():geo)
  }
  root.clear()
  for(const [material,parts] of byMaterial) {
    const merged=mergeGeometries(parts,false)
    if(merged)root.add(new T.Mesh(merged,material))
    else for(const part of parts)root.add(new T.Mesh(part,material))
  }
  return root
}

function wheel(parent:T.Group,x:number,motor=false) {
  const g=group(parent,x,bikeGeometry.wheelRadius,0)
  const tire=new T.Mesh(new T.TorusGeometry(.322,.024,10,40),tyre)
  g.add(tire)
  const wall=new T.Mesh(new T.TorusGeometry(.312,.006,6,40),cream)
  wall.position.z=.018
  g.add(wall)
  const wall2=wall.clone(); wall2.position.z=-.018; g.add(wall2)
  const rim=new T.Mesh(new T.TorusGeometry(.303,.009,8,40),alloy)
  g.add(rim)
  // Crossed spokes, alternating flange sides the way a real wheel is laced.
  for(let i=0;i<24;i++) {
    const a=i*Math.PI/12, lean=(i%2?1:-1)*.32
    rod(g,alloy,Math.cos(a+lean)*.032,Math.sin(a+lean)*.032,(i%2?1:-1)*.02,
      Math.cos(a)*.3,Math.sin(a)*.3,0,.0016,4)
  }
  rod(g,steel,0,0,-.055,0,0,.055,motor?.075:.032,14)
  rod(g,dark,0,0,-.062,0,0,-.05,.018,8)
  rod(g,dark,0,0,.05,0,0,.062,.018,8)
  if(motor) {
    rod(g,dark,0,0,-.038,0,0,.038,.082,18)
    for(let i=0;i<10;i++) {
      const a=i*Math.PI/5
      box(g,steel,Math.cos(a)*.078,Math.sin(a)*.078,0,.012,.012,.07,0,0,a)
    }
  }
  return g
}

function fender(parent:T.Group,x:number,mat:T.Material,from:number,length:number,y=bikeGeometry.wheelRadius) {
  const arc=new T.Mesh(new T.TorusGeometry(.362,.012,6,28,length),mat)
  arc.position.set(x,y,0)
  arc.rotation.z=from
  arc.scale.z=2.6
  parent.add(arc)
  for(const a of [from+.12,from+length-.12])
    rod(parent,steel,x,y,.045,
      x+Math.cos(a)*.355,y+Math.sin(a)*.355,.03,.003,5)
}

function basket(parent:T.Group) {
  const g=group(parent,.585,.86,0)
  const wire=steel
  // Tapered wire basket: rim, base, uprights and two hoops.
  const top=[.17,.19], base=[.13,.145], h=.24
  for(const [y,sx,sz] of [[h/2,top[0],top[1]],[-h/2,base[0],base[1]],[0,(top[0]+base[0])/2,(top[1]+base[1])/2]] as const) {
    for(const s of [-1,1]) {
      rod(g,wire,-sx,y,s*sz,sx,y,s*sz,y>0?.007:.004,6)
      rod(g,wire,s*sx,y,-sz,s*sx,y,sz,y>0?.007:.004,6)
    }
  }
  for(let i=-4;i<=4;i++) {
    const t=i/4
    for(const s of [-1,1])
      rod(g,wire,t*base[0],-h/2,s*base[1],t*top[0],h/2,s*top[1],.0035,4)
  }
  for(let i=-3;i<=3;i++) {
    const t=i/3
    for(const s of [-1,1])
      rod(g,wire,s*base[0],-h/2,t*base[1],s*top[0],h/2,t*top[1],.0035,4)
    rod(g,wire,-base[0],-h/2,t*base[1],base[0],-h/2,t*base[1],.0035,4)
  }
  rod(g,steel,-.2,-.16,.07,-.1,-.05,.05,.008)
  rod(g,steel,-.2,-.16,-.07,-.1,-.05,-.05,.008)
  return g
}

function deliveryBox(parent:T.Group) {
  const orange=0xe85d14
  const side=label(640,480,c=>{
    rect(c,'#e85d14',0,0,640,480)
    rect(c,'#c64c0d',0,0,640,54)
    rect(c,'#f6f0e4',36,92,568,250,18)
    txt(c,'高円寺デリバリー',320,178,64,'#20303a')
    txt(c,'KŌENJI DELIVERY',320,252,44,'#e85d14')
    txt(c,'あたたかいうちに',320,306,34,'#5a6a72',500)
    for(let i=0;i<7;i++)rect(c,'#c64c0d',30+i*92,392,46,58,6)
  })
  const back=label(480,480,c=>{
    rect(c,'#e85d14',0,0,480,480)
    rect(c,'#c64c0d',0,0,480,54)
    c.beginPath(); c.arc(240,220,118,0,Math.PI*2)
    c.fillStyle='#f6f0e4'; c.fill()
    txt(c,'配達',240,205,92,'#20303a')
    txt(c,'DELIVERY',240,290,38,'#e85d14')
    rect(c,'#20303a',150,400,180,34,8)
    txt(c,'07',240,418,40,'#f6f0e4')
  })
  const g=group(parent,-.66,1.0,0)
  const shell=paint(orange,.58,.03)
  slab(g,shell,0,0,0,.46,.46,.44,.035)
  slab(g,paint(0xc64c0d,.6,.03),.005,.245,0,.48,.055,.46,.02)
  for(const s of [-1,1]) {
    const face=new T.Mesh(new T.PlaneGeometry(.43,.4),side)
    face.position.set(0,-.01,s*.223)
    if(s<0)face.rotation.y=Math.PI
    g.add(face)
    box(g,dark,.1,.19,s*.226,.09,.05,.012)
  }
  const rear=new T.Mesh(new T.PlaneGeometry(.4,.4),back)
  rear.position.set(-.233,-.01,0); rear.rotation.y=-Math.PI/2; g.add(rear)
  // Straps over the lid and a reflective band, because this box works.
  for(const x of [-.15,.16]) {
    box(g,dark,x,.02,0,.035,.5,.465)
    box(g,steel,x,.1,.235,.05,.07,.012)
  }
  box(g,cream,-.236,-.17,0,.008,.045,.36)
  return g
}

export type BicycleOptions={color?:number,delivery?:boolean,basket?:boolean,crate?:boolean,moving?:boolean}

export function buildBicycle({color=0x176b6b,delivery=false,basket:hasBasket=true,crate=false,moving=false}:BicycleOptions={}) {
  const frame=paint(color,.32,.35)
  const root=new T.Group()
  const body=new T.Group(); root.add(body)
  const {rearX,frontX,wheelRadius,bracket}=bikeGeometry
  const rearWheel=wheel(root,rearX,true)
  // Steering assembly pivoting at the head tube: fork, front wheel,
  // bars, basket and lamp all turn together.
  const steer=group(root,.425,.9,0)
  const front=new T.Group(); steer.add(front)
  const frontWheel=wheel(steer,frontX-.425,false)
  frontWheel.position.y=wheelRadius-.9
  for(const s of [-1,1]) {
    rod(front,frame,-.01,-.02,s*.045,frontX-.425-.015,wheelRadius-.9+.03,s*.05,.013,8)
    rod(front,alloy,-.005,.02,s*.04,.02,-.22,s*.048,.008,6)
  }
  fender(steer,frontX-.425,frame,.35,2.15,wheelRadius-.9)
  // Stem and swept-back city bars with grips, levers, bell and cables.
  rod(front,alloy,-.015,.06,0,-.085,.185,0,.016,10)
  rod(front,dark,-.085,.185,-.03,-.085,.185,.03,.02,8)
  for(const s of [-1,1]) {
    rod(front,alloy,-.085,.19,0,-.1,.2,s*.14,.011,8)
    rod(front,alloy,-.1,.2,s*.14,-.165,.198,s*.235,.011,8)
    rod(front,rubber,-.155,.198,s*.22,-.185,.195,s*.29,.018,10)
    rod(front,steel,-.12,.175,s*.17,-.19,.13,s*.2,.005,6)
    box(front,dark,-.105,.205,s*.13,.055,.035,.07,0,s*.2,0)
    const cable=new T.CatmullRomCurve3([
      new T.Vector3(-.11,.19,s*.13),new T.Vector3(-.05,.1,s*.1),
      new T.Vector3(0,-.08,s*.055),new T.Vector3(.05,-.3,s*.05),
    ])
    front.add(new T.Mesh(new T.TubeGeometry(cable,14,.004,5),dark))
  }
  ball(front,alloy,-.09,.225,.07,.026,.016,.026)
  box(front,dark,-.12,.22,-.055,.07,.045,.012,-.3,0,0)
  box(front,paint(0x9fd8d2,.25,.1,1.2),-.126,.228,-.055,.058,.034,.006,-.3,0,0)
  // Headlamp under the basket stays.
  rod(front,steel,.06,-.1,0,.13,-.13,0,.007)
  slab(front,dark,.16,-.135,0,.07,.075,.09,.018)
  box(front,paint(0xfff0c0,.2,0,2.4),.198,-.135,0,.012,.058,.072)
  if(hasBasket){const b=basket(front); b.position.x-=.425; b.position.y-=.9}

  // Frame. The down tube dips low enough to step through, which is how the
  // rider will get on with a delivery box behind the saddle.
  rod(body,frame,.405,1.0,0,.445,.8,0,.021,12)
  for(const s of [-1,1]) {
    rod(body,frame,.43,.85,s*.018,.3,.56,s*.038,.014,10)
    rod(body,frame,.3,.56,s*.038,.07,.365,s*.032,.014,10)
    rod(body,frame,.07,.365,s*.032,bracket.x,bracket.y,s*.02,.014,10)
    rod(body,frame,-.285,.875,s*.035,rearX+.01,wheelRadius+.01,s*.055,.009,8)
    rod(body,frame,bracket.x,bracket.y,s*.035,rearX+.01,wheelRadius,s*.055,.009,8)
  }
  rod(body,frame,bracket.x,bracket.y,0,-.285,.885,0,.017,12)
  rod(body,alloy,-.285,.87,0,-.305,.925,0,.013,10)
  box(body,dark,-.29,.885,0,.055,.04,.055)
  // Saddle on springs, seat clamp, and the battery behind the seat tube.
  slab(body,paint(0x3a2d24,.62,.02),-.31,.945,0,.25,.055,.19,.024,0,0,.045)
  slab(body,paint(0x4a382b,.58,.02),-.305,.962,0,.22,.032,.165,.015,0,0,.045)
  for(const s of [-1,1])rod(body,steel,-.36,.9,s*.06,-.36,.928,s*.06,.012,6)
  slab(body,dark,-.185,.55,0,.085,.4,.075,.018,0,0,.365)
  box(body,paint(0x37c8b4,.3,.1,1.4),-.145,.68,.04,.018,.07,.006,0,0,.365)
  box(body,steel,-.185,.36,0,.1,.035,.085,0,0,.365)
  // Chain case, ring, chain run and rear brake.
  rod(body,dark,bracket.x,bracket.y,.052,bracket.x,bracket.y,.066,.105,24)
  rod(body,steel,bracket.x,bracket.y,.045,bracket.x,bracket.y,.052,.088,24)
  slab(body,frame,-.3,.335,.058,.46,.105,.014,.045,0,0,-.02)
  rod(body,dark,bracket.x,.39,.05,rearX,.39,.05,.006,6)
  rod(body,dark,bracket.x,.225,.05,rearX,.30,.05,.006,6)
  rod(body,steel,rearX,wheelRadius,.04,rearX,wheelRadius,.07,.045,14)
  fender(body,rearX,frame,.15,2.5)
  box(body,red,-.905,.52,0,.015,.06,.09,0,0,.5)
  // Rear rack.
  for(const s of [-1,1]) {
    rod(body,alloy,-.72,.755,s*.14,-.24,.765,s*.14,.008,6)
    rod(body,steel,-.68,.75,s*.13,rearX,wheelRadius+.02,s*.055,.006,6)
    rod(body,steel,-.27,.76,s*.13,-.29,.86,s*.04,.006,6)
  }
  for(let i=0;i<6;i++)rod(body,alloy,-.7+i*.09,.76,-.14,-.7+i*.09,.76,.14,.005,5)
  if(delivery)deliveryBox(body)
  else if(crate) {
    const g=group(body,-.48,.9,0)
    const plastic=paint(0x2e4a5a,.7,.02)
    for(const s of [-1,1]) {
      box(g,plastic,0,.12,s*.17,.42,.05,.025)
      box(g,plastic,s*.2,.12,0,.025,.05,.36)
      for(let i=0;i<6;i++)box(g,plastic,-.18+i*.072,0,s*.17,.025,.24,.02)
    }
    box(g,plastic,0,-.12,0,.42,.025,.36)
  }
  // Cranks and pedals turn as one piece; the stand swings from by the
  // rear axle, on the side the rider mounts from.
  const cranks=group(root,bracket.x,bracket.y,0)
  rod(cranks,steel,0,0,-.09,0,0,.09,.016,10)
  for(const s of [-1,1]) {
    rod(cranks,alloy,0,0,s*.07,s*bikeGeometry.crank*.72,-s*bikeGeometry.crank*.72,s*.085,.011,8)
    box(cranks,dark,s*bikeGeometry.crank*.72,-s*bikeGeometry.crank*.72,s*.13,.13,.022,.085)
    box(cranks,rubber,s*bikeGeometry.crank*.72,-s*bikeGeometry.crank*.72+.014,s*.13,.115,.008,.075)
  }
  const stand=group(root,-.42,.34,.07)
  rod(stand,steel,0,0,0,-.06,-.31,.13,.009,8)
  box(stand,dark,-.065,-.325,.14,.09,.018,.05)
  ball(stand,dark,0,0,0,.028,.028,.028)

  if(moving) {
    collapse(body); collapse(front); collapse(rearWheel); collapse(frontWheel)
    collapse(cranks); collapse(stand)
  }
  return {group:root,body,steer,frontWheel,rearWheel,cranks,stand}
}
