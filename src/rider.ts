import * as T from 'three'
import { ball, box, paint, rod, slab } from './parts'
import { collapse } from './bicycle'

// The courier, who exists only when the camera leaves their eyes. Hands and
// feet are placed where the bicycle needs them and elbows and knees are
// solved from those targets, so a grip or a pedal can never drift out of
// reach during the mounting sequence.
export type Pose = {
  hips:T.Vector3, yaw:number, lean:number, headYaw:number, headPitch:number,
  handNear:T.Vector3, handFar:T.Vector3, footNear:T.Vector3, footFar:T.Vector3,
}

const jacket=paint(0x175e63,.68,.02)
const jacketDark=paint(0x11484d,.72,.02)
const trousers=paint(0x272d36,.78,.02)
const reflective=paint(0xf06415,.42,.08,.35)
const dark=paint(0x1d1f22,.7,.05)
const neutral=paint(0x9a8d80,.72,0)
const UPPER_ARM=.32, FOREARM=.30, THIGH=.45, SHIN=.45

function bone(parent:T.Group,radius:number,length:number,material:T.Material) {
  const mesh=new T.Mesh(new T.CapsuleGeometry(radius,Math.max(.02,length-radius*1.4),5,12),material)
  parent.add(mesh)
  return mesh
}
const UP=new T.Vector3(0,1,0)
function place(mesh:T.Object3D,a:T.Vector3,b:T.Vector3) {
  mesh.position.copy(a).add(b).multiplyScalar(.5)
  const dir=b.clone().sub(a)
  if(dir.lengthSq()>1e-8)mesh.quaternion.setFromUnitVectors(UP,dir.normalize())
}

// Two-bone IK with a pole direction, clamping unreachable targets to the
// length of the limb instead of stretching either bone.
function solve(a:T.Vector3,target:T.Vector3,l1:number,l2:number,pole:T.Vector3) {
  const to=target.clone().sub(a)
  const distance=T.MathUtils.clamp(to.length(),.12,l1+l2-.012)
  const dir=to.normalize()
  const end=a.clone().addScaledVector(dir,distance)
  const along=(l1*l1-l2*l2+distance*distance)/(2*distance)
  const height=Math.sqrt(Math.max(0,l1*l1-along*along))
  const bend=pole.clone().addScaledVector(dir,-pole.dot(dir))
  if(bend.lengthSq()<1e-6)bend.set(0,0,1)
  bend.normalize()
  return {mid:a.clone().addScaledVector(dir,along).addScaledVector(bend,height),end}
}

export function createRider() {
  const root=new T.Group()
  const upperNear=bone(root,.062,UPPER_ARM,jacket)
  const upperFar=bone(root,.062,UPPER_ARM,jacket)
  const foreNear=bone(root,.05,FOREARM,jacketDark)
  const foreFar=bone(root,.05,FOREARM,jacketDark)
  const thighNear=bone(root,.082,THIGH,trousers)
  const thighFar=bone(root,.082,THIGH,trousers)
  const shinNear=bone(root,.06,SHIN,trousers)
  const shinFar=bone(root,.06,SHIN,trousers)
  const handNear=ball(root,dark,0,0,0,.055,.045,.06)
  const handFar=ball(root,dark,0,0,0,.055,.045,.06)

  // Torso built facing +X, then oriented as a whole between hips and chest.
  const torso=new T.Group(); root.add(torso)
  {
    const body=new T.Mesh(new T.CapsuleGeometry(.165,.34,6,16),jacket)
    body.scale.set(.82,1,1.18)
    torso.add(body)
    const hips=new T.Mesh(new T.SphereGeometry(.16,16,12),trousers)
    hips.position.y=-.27; hips.scale.set(.88,.82,1.12); torso.add(hips)
    box(torso,reflective,0,-.13,0,.285,.055,.4)
    box(torso,paint(0xd8dee2,.35,.3,.25),0,-.065,0,.29,.028,.405)
    box(torso,dark,.138,.08,0,.018,.42,.028)
    box(torso,jacketDark,.125,.16,.1,.035,.11,.13)
    box(torso,jacketDark,.125,-.02,-.11,.035,.13,.14)
    const collar=new T.Mesh(new T.TorusGeometry(.105,.032,8,18),jacketDark)
    collar.position.y=.3; collar.rotation.x=Math.PI/2; torso.add(collar)
    // A slim sling bag for the phone and keys; the food rides in the box
    // on the rack, not on the courier's back.
    slab(torso,paint(0x232a30,.72,.03),-.16,-.08,.1,.1,.3,.22,.035)
    box(torso,reflective,-.215,-.06,.1,.012,.16,.16)
    box(torso,dark,.02,.14,.02,.3,.035,.045,0,.5,-.45)
    collapse(torso)
  }

  const head=new T.Group(); root.add(head)
  {
    const face=new T.Mesh(new T.SphereGeometry(.115,20,15),neutral)
    face.scale.set(.92,1.08,.96); head.add(face)
    // Helmet, peak, vents, strap, glasses and a mask pulled up against the
    // evening air. The courier is gear and posture, not a portrait.
    const shell=new T.Mesh(new T.SphereGeometry(.138,22,14,0,Math.PI*2,0,Math.PI*.62),
      paint(0xe8e4da,.34,.12))
    shell.position.y=.018; shell.scale.set(1.08,1,1); head.add(shell)
    const stripe=new T.Mesh(new T.SphereGeometry(.141,22,8,0,Math.PI*2,0,Math.PI*.3),reflective)
    stripe.position.y=.02; stripe.scale.set(1.08,.72,.42); head.add(stripe)
    slab(head,dark,.145,.035,0,.11,.014,.15,.006,0,0,-.1)
    for(let i=-2;i<=2;i++)box(head,dark,-.01,.145,i*.048,.13,.014,.022,0,0,-.08)
    for(const s of [-1,1])rod(head,dark,-.02,.03,s*.12,.035,-.115,s*.07,.009,6)
    box(head,dark,.104,.018,0,.035,.055,.19)
    box(head,paint(0x141c22,.18,.5),.112,.018,.052,.02,.048,.078)
    box(head,paint(0x141c22,.18,.5),.112,.018,-.052,.02,.048,.078)
    slab(head,paint(0xdfe5e2,.8,0),.082,-.07,0,.09,.1,.15,.03,0,0,.12)
    collapse(head)
  }

  const shoes=[0,1].map(()=>{
    const shoe=new T.Group(); root.add(shoe)
    slab(shoe,paint(0x23272c,.62,.05),.035,-.035,0,.27,.075,.105,.03)
    box(shoe,paint(0xe8e4da,.7,0),.035,-.078,0,.28,.025,.11)
    box(shoe,reflective,-.085,-.03,0,.035,.06,.11)
    for(let i=0;i<3;i++)box(shoe,dark,.02+i*.045,.012,0,.02,.014,.09,0,0,.2)
    collapse(shoe)
    return shoe
  })

  function setPose(pose:Pose) {
    const forward=new T.Vector3(Math.cos(pose.yaw),0,-Math.sin(pose.yaw))
    const side=new T.Vector3(Math.sin(pose.yaw),0,Math.cos(pose.yaw))
    const torsoDir=forward.clone().multiplyScalar(Math.sin(pose.lean))
      .addScaledVector(UP,Math.cos(pose.lean)).normalize()
    const chest=pose.hips.clone().addScaledVector(torsoDir,.52)
    // Basis with local +Y along the torso and +X facing the way they face.
    const z=side.clone()
    const x=new T.Vector3().crossVectors(torsoDir,z).normalize()
    z.crossVectors(x,torsoDir).normalize()
    torso.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,torsoDir,z))
    torso.position.copy(pose.hips).addScaledVector(torsoDir,.27)

    head.position.copy(chest).addScaledVector(torsoDir,.17).add(new T.Vector3(0,.045,0))
    head.rotation.set(0,0,0)
    head.rotateY(pose.yaw+pose.headYaw)
    head.rotateZ(-(pose.lean*.45+pose.headPitch))

    const limbs=[
      {joint:chest.clone().addScaledVector(side,.2),target:pose.handNear,l1:UPPER_ARM,l2:FOREARM,
        pole:forward.clone().multiplyScalar(-1).add(new T.Vector3(0,-.7,0)).addScaledVector(side,.35),
        a:upperNear,b:foreNear,end:handNear},
      {joint:chest.clone().addScaledVector(side,-.2),target:pose.handFar,l1:UPPER_ARM,l2:FOREARM,
        pole:forward.clone().multiplyScalar(-1).add(new T.Vector3(0,-.7,0)).addScaledVector(side,-.35),
        a:upperFar,b:foreFar,end:handFar},
      {joint:pose.hips.clone().addScaledVector(side,.105),target:pose.footNear,l1:THIGH,l2:SHIN,
        pole:forward.clone().addScaledVector(side,.18),a:thighNear,b:shinNear,end:shoes[0]},
      {joint:pose.hips.clone().addScaledVector(side,-.105),target:pose.footFar,l1:THIGH,l2:SHIN,
        pole:forward.clone().addScaledVector(side,-.18),a:thighFar,b:shinFar,end:shoes[1]},
    ]
    limbs.forEach((limb,i)=>{
      const {mid,end}=solve(limb.joint,limb.target,limb.l1,limb.l2,limb.pole)
      place(limb.a,limb.joint,mid)
      place(limb.b,mid,end)
      limb.end.position.copy(end)
      if(i>=2)limb.end.rotation.set(0,pose.yaw,0)
    })
  }
  return {group:root,setPose}
}
