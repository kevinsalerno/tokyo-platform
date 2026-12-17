import * as T from 'three'
import { ball, box, label, paint, random, rod, slab } from './parts'
import { group, rect, sheet, txt, ink, white, type Page } from './stationArt'
import { concrete, paving } from './surface'
import { buildBicycle } from './bicycle'
import { posters } from './stationPrint'
import { avenue } from './cityStreet'
import {
  exitOpening, flightOneEnd, flightTwoStart, forecourt, gateBodies, gateX, hall,
  landingLevel, stairBottom, streetLevel,
} from './navigation'

// Everything below the island platform: the second flight, the concourse
// under the viaduct with its ticket gates, the north frontage and the
// forecourt where the bicycles are parked. It goes into the raw model, so
// 2126 inherits the same rooms with the power off and the weather in.
const G=streetLevel
const steel=paint(0x8f948f,.35,.7)
const darkSteel=paint(0x4c504d,.55,.5)
const rubber=paint(0x272827,.7,.1)
const cream=paint(0xd6d0be,.62,.05,.07)
const teal=paint(0x2f6f6a,.5,.12,.05)
const concretePaint=paint(0x9a968c,.85,.03,.05)
const girder=paint(0x5d615c,.6,.42)
const lampGlow=paint(0xfff1cf,.35,0,3.2)
const caution=paint(0xe9b229,.61,.08)

// A few self-lit finishes stand in for the concourse lighting. The probe
// field only knows the platform, and real point lights would recompile
// every station shader for one room.
const finishes=new Map<string,T.Material>()
function tiles(length:number,warm=false) {
  const key=`tile/${Math.round(length*2)}/${warm}`
  if(finishes.has(key))return finishes.get(key)!
  const band=warm?'#b95f1e':'#265f5a', base=warm?'#d6ccb6':'#cfc9b8'
  const material=label(1400,512,c=>{
    rect(c,'#8f8a7c',0,0,1400,512)
    const rand=random(417)
    const cols=Math.max(4,Math.round(length/.3)), rows=10
    const w=1400/cols, h=470/rows
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++) {
      const tone=rand()
      rect(c,y===2?band:tone<.1?'#bfb7a2':tone<.18?'#ddd6c4':base,x*w+1.5,y*h+1.5,w-3,h-3)
      rect(c,'#ffffff26',x*w+1.5,y*h+1.5,w-3,5)
      rect(c,'#4a42322a',x*w+1.5,y*h+h-7,w-3,5)
      if(rand()<.05)rect(c,'#6a5c42aa',x*w+rand()*w*.7,y*h+rand()*h*.7,3+rand()*9,2+rand()*5)
    }
    rect(c,'#33362f',0,470,1400,42)
    rect(c,'#ffffff22',0,470,1400,5)
    const grime=c.createLinearGradient(0,300,0,512)
    grime.addColorStop(0,'#4a3d2800'); grime.addColorStop(1,'#4a3d2855')
    c.fillStyle=grime; c.fillRect(0,300,1400,212)
    for(let i=0;i<1400;i++) {
      c.fillStyle=`rgba(70,62,45,${rand()*.2})`
      c.fillRect(rand()*1400,340+rand()*172,rand()*26,rand()*4)
    }
    for(let i=0;i<26;i++) {
      const x=rand()*1400
      c.fillStyle=`rgba(80,72,55,${.05+rand()*.12})`
      c.fillRect(x,rand()*180,3+rand()*7,90+rand()*260)
    }
  },.13)
  finishes.set(key,material)
  return material
}

// Board-formed concrete above the tiles, with formwork joints, tie holes
// and the stains a viaduct sheds into its own concourse.
function concreteWall(length:number) {
  const key=`concrete/${Math.round(length*2)}`
  if(finishes.has(key))return finishes.get(key)!
  const material=label(1400,360,c=>{
    rect(c,'#98938a',0,0,1400,360)
    const rand=random(991)
    const cols=Math.max(2,Math.round(length/1.8))
    for(let i=0;i<9000;i++) {
      c.fillStyle=rand()<.5?`rgba(255,250,238,${rand()*.14})`:`rgba(52,48,40,${rand()*.16})`
      c.fillRect(rand()*1400,rand()*360,1+rand()*3,1+rand()*2)
    }
    for(let i=0;i<=cols;i++) {
      const x=i*1400/cols
      rect(c,'#6e6a62',x-2,0,4,360)
      rect(c,'#c4bfb2',x+2,0,2,360)
      for(const y of [70,180,290]) {
        c.beginPath();c.arc(x+1400/cols/2,y,9,0,Math.PI*2)
        c.fillStyle='#7c776d';c.fill()
        c.beginPath();c.arc(x+1400/cols/2,y,5,0,Math.PI*2)
        c.fillStyle='#5d594f';c.fill()
      }
    }
    rect(c,'#6e6a62',0,176,1400,4)
    for(let i=0;i<34;i++) {
      const x=rand()*1400, w=6+rand()*46
      const stain=c.createLinearGradient(0,0,0,360)
      stain.addColorStop(0,`rgba(66,58,44,${.12+rand()*.2})`)
      stain.addColorStop(1,'rgba(66,58,44,0)')
      c.fillStyle=stain; c.fillRect(x,0,w,140+rand()*220)
    }
  },.07)
  finishes.set(key,material)
  return material
}

function signMaterial(w:number,h:number,draw:(c:Page)=>void,glow=.85) {
  return label(w,h,draw,glow)
}

// Double-sided hanging sign with a casing, hung from rods that run up to
// whatever ceiling the caller names.
function hanging(parent:T.Group,x:number,y:number,z:number,ry:number,w:number,h:number,
                 face:T.Material,ceiling=-2.34,back=face) {
  const g=group(parent,x,y,z,ry)
  slab(g,darkSteel,0,0,0,w,h,.09,.015)
  for(const s of [-1,1]) {
    sheet(g,s>0?face:back,0,0,s*.048,w-.04,h-.04,s>0?0:Math.PI)
    rod(g,steel,s*w*.36,h/2,0,s*w*.36,ceiling-y,0,.012,8)
    box(g,darkSteel,s*w*.36,ceiling-y-.03,0,.12,.06,.12)
  }
  return g
}

function exitFace(arrow:string,japanese:string,english:string) {
  return signMaterial(1280,320,c=>{
    rect(c,'#ffda13',0,0,1280,320)
    rect(c,ink,34,34,252,252,22)
    txt(c,arrow,160,168,205,'#ffda13')
    c.textAlign='left'
    c.fillStyle=ink
    c.font='700 118px "Yu Gothic",Meiryo,sans-serif'
    c.fillText(japanese,340,128)
    c.font='700 66px Arial,sans-serif'
    c.fillText(english,344,240)
    c.textAlign='center'
  })
}

let printed:T.Material[]=[]
const poster=(kind:number)=>printed[kind%printed.length]

function framed(parent:T.Group,x:number,y:number,z:number,ry:number,w:number,h:number,face:T.Material) {
  const g=group(parent,x,y,z,ry)
  box(g,darkSteel,0,0,-.025,w+.07,h+.07,.05)
  sheet(g,face,0,0,.004,w,h)
  box(g,steel,0,h/2+.045,0,w+.1,.025,.07)
  return g
}

// Second flight and the half landing, in the language of the flight above:
// pale treads, steel nosings, a yellow line, tiled cheeks and a handrail
// that runs without a break from the platform to the concourse.
function stairs(root:T.Group) {
  const g=group(root,0,0,0)
  const tread=paint(0x79766c,.8,.05,.05)
  box(g,tread,0,landingLevel-.09,(flightOneEnd+flightTwoStart)/2,2,.18,flightOneEnd-flightTwoStart)
  const steps=24, drop=(landingLevel-G)/steps, run=(flightTwoStart-stairBottom)/steps
  for(let i=0;i<steps;i++) {
    const y=landingLevel-drop*(i+1), z=flightTwoStart-run*(i+.5)
    box(g,tread,0,y-.097,z,2,.194,run)
    box(g,steel,0,y,z-run/2+.027,1.994,.009,.048)
    box(g,caution,0,y+.004,z-run/2+.072,1.994,.008,.033)
    box(g,rubber,0,y+.003,z-run/2+.108,1.994,.006,.031)
  }
  for(const s of [-1,1]) {
    // Tiled cheeks from the platform deck down past the concourse ceiling.
    const cheek=group(g,s*1.08,0,-23.7,s>0?-Math.PI/2:Math.PI/2)
    box(g,concretePaint,s*1.14,(G-1.7)/2,-23.7,.18,-1.7-G,9.4)
    sheet(cheek,tiles(9.4,s<0),0,-5.2,.04,9.4,4.6)
    sheet(cheek,concreteWall(9.4),0,-2.3,.04,9.4,1.2)
    // Handrail: level across the landing, then down the second flight.
    rod(g,steel,s*.852,landingLevel+.91,flightOneEnd+.25,s*.852,landingLevel+.91,flightTwoStart,.035,14)
    rod(g,steel,s*.852,landingLevel+.91,flightTwoStart,s*.852,G+.91,stairBottom-.15,.035,14)
    rod(g,steel,s*.852,G+.91,stairBottom-.15,s*.852,G+.91,stairBottom-.55,.035,14)
    for(let i=0;i<7;i++) {
      const t=i/6
      const z=flightTwoStart+(stairBottom-flightTwoStart)*t
      const y=landingLevel+(G-landingLevel)*t
      rod(g,steel,s*.852,y+.8,z,s*.852,y+.91,z,.016)
      rod(g,steel,s*.852,y+.8,z,s*.99,y+.8,z,.016)
    }
    // Wall lights washing the tiles, and a cable run in the corner.
    for(const z of [-21.5,-25,-28.2]) {
      const y=z>-22?landingLevel+2.2:z>-27?-3.4:-3.8
      if(z===-28.2)continue
      box(g,darkSteel,s*1.0,y+.07,z,.07,.06,.72)
      box(g,lampGlow,s*.985,y,z,.045,.07,.64)
    }
    rod(g,rubber,s*1.0,-2.05,-19.3,s*1.0,-2.05,-28,.022,6)
  }
  for(const z of [-21,-24.2,-27.2]) {
    box(g,darkSteel,0,-1.84,z,.24,.07,1.5)
    for(const x of [-.06,.06])rod(g,lampGlow,x,-1.9,z-.68,x,-1.9,z+.68,.02,8)
  }
  // The exit sign on the header the player walks under at the stair foot,
  // and its counterpart for anyone heading back up to the trains.
  sheet(g,exitFace('→','北口・改札','North Exit · Gates'),0,-3.85,-27.96,2.1,.52,0)
  hanging(g,0,-4.3,-29.2,0,2.0,.5,exitFace('→','北口','North Exit'),-2.34,
    exitFace('↑','のりば','Platforms 3 · 4'))
  // Fare and wayfinding notices on the landing cheeks.
  framed(g,1.0,landingLevel+1.45,-20.05,-Math.PI/2,.72,1.0,poster(2))
  framed(g,-1.0,G+1.7,-27.2,Math.PI/2,.72,1.0,poster(0))
}

// One wall run: concrete block, tiled wainscot to hand height and a bit,
// a steel trim line, and conduit where the tiles stop.
function wall(parent:T.Group,x:number,z:number,ry:number,length:number,warm=false,top=-2.34) {
  const g=group(parent,x,0,z,ry)
  box(g,concretePaint,0,(G+top)/2,-.14,length,top-G,.28)
  sheet(g,tiles(length,warm),0,G+1.42,.005,length,2.84)
  sheet(g,concreteWall(length),0,(G+2.88+top)/2,.005,length,top-G-2.88)
  box(g,steel,0,G+2.86,.01,length,.045,.05)
  rod(g,rubber,-length/2,G+3.25,.06,length/2,G+3.25,.06,.028,6)
  rod(g,steel,-length/2,G+3.42,.05,length/2,G+3.42,.05,.018,6)
  for(let d=-length/2+.7;d<length/2;d+=1.45)
    box(g,darkSteel,d,G+3.33,.045,.05,.3,.06)
  return g
}

function column(parent:T.Group,x:number,z:number) {
  const g=group(parent,x,0,z)
  slab(g,cream,0,(G-2.34)/2,0,.58,-2.34-G,.58,.02)
  box(g,teal,0,G+1.35,0,.6,2.7,.6)
  box(g,darkSteel,0,G+.09,0,.66,.18,.66)
  box(g,steel,0,G+2.74,0,.64,.06,.64)
  box(g,girder,0,-2.55,0,.9,.32,.9)
  const plate=label(192,640,c=>{
    rect(c,white,0,0,192,640)
    rect(c,'#43972c',0,0,192,74)
    ;[...'こうえんじ'].forEach((char,i)=>txt(c,char,96,150+86*i,76))
    txt(c,'Kōenji',96,600,34)
  },.3)
  for(const s of [-1,1])sheet(g,plate,s*.305,G+1.65,0,.34,1.13,s*Math.PI/2)
  return g
}

function ceilingLights(parent:T.Group) {
  for(const z of [-33.2,-31.3,-29.4]) {
    // Twin-tube fittings in a row, with the odd tube replaced and brighter.
    for(const x of [-1.6,1.4,4.4,7.2]) {
      const g=group(parent,x,-3.28,z)
      for(const s of [-1,1])rod(g,steel,s*.95,.05,0,s*.95,.94,0,.012,6)
      box(g,darkSteel,0,.05,0,2.3,.09,.24)
      box(g,cream,0,-.005,0,2.24,.035,.2)
      for(const s of [-1,1])
        rod(g,(x+z)%3===0?paint(0xe8f4ff,.3,0,3.6):lampGlow,-1.08,-.045,s*.055,1.08,-.045,s*.055,.021,8)
    }
  }
}

// Ticket gates. Every lane is open, because the interesting lock today is
// on the bicycle, but the readers still glow and the arrows point the way.
function gates(parent:T.Group) {
  const reader=paint(0x35c4e8,.25,.1,2.2)
  const green=paint(0x2fe07a,.25,.1,2.0)
  const flap=new T.MeshStandardMaterial({color:0xf0a03a,roughness:.35,metalness:.05,transparent:true,opacity:.82})
  const endFace=signMaterial(256,256,c=>{
    rect(c,'#20262a',0,0,256,256)
    c.fillStyle='#2fe07a'
    c.beginPath()
    c.moveTo(48,96); c.lineTo(140,96); c.lineTo(140,56); c.lineTo(216,128)
    c.lineTo(140,200); c.lineTo(140,160); c.lineTo(48,160); c.closePath(); c.fill()
    txt(c,'IC',128,232,40,'#9fdcff')
  },1.1)
  for(const z of gateBodies) {
    const g=group(parent,gateX,0,z)
    slab(g,paint(0xc7cbc6,.3,.68),0,G+.52,0,1.72,1.04,.28,.05)
    box(g,darkSteel,0,G+.05,0,1.78,.1,.34)
    box(g,paint(0x2b3338,.4,.4),0,G+1.06,0,1.66,.045,.24)
    for(const s of [-1,1]) {
      // IC reader pad, ticket slot and a small screen at each end.
      const x=s*.68
      slab(g,darkSteel,x,G+1.1,.02,.34,.05,.22,.02,0,0,s*-.12)
      rod(g,reader,x,G+1.145,.02,x,G+1.16,.02,.075,20)
      box(g,rubber,s*.38,G+1.09,0,.2,.018,.035)
      box(g,paint(0xbfe3ea,.25,.1,1.1),s*.16,G+1.095,0,.16,.014,.13)
      sheet(g,endFace,s*.865,G+.62,0,.22,.22,s*Math.PI/2)
      box(g,green,s*.8,G+1.02,0,.05,.035,.16)
      // Flaps folded back into the body, hinges and sensors along the top.
      for(const side of [-1,1]) {
        box(g,flap,s*.42,G+.58,side*.155,.46,.62,.018)
        for(let i=0;i<4;i++)ball(g,rubber,-.6+i*.4,G+.92,side*.145,.018,.018,.01)
      }
    }
    box(g,paint(0xe85d14,.45,.15),0,G+.82,.145,1.7,.07,.012)
    box(g,paint(0xe85d14,.45,.15),0,G+.82,-.145,1.7,.07,.012)
  }
  // Glass returns from the end gates to both walls.
  const glass=new T.MeshStandardMaterial({color:0xaec6c2,roughness:.12,metalness:.2,transparent:true,opacity:.34,side:T.DoubleSide})
  for(const [z1,z2] of [[hall.south,-34.04],[-28.66,hall.north]] as const) {
    const length=Math.abs(z2-z1), z=(z1+z2)/2
    box(parent,glass,gateX,G+.58,z,.018,1.02,length)
    box(parent,steel,gateX,G+1.12,z,.05,.05,length)
    for(const end of [z1+.04,z2-.04])rod(parent,steel,gateX,G,end,gateX,G+1.14,end,.026,10)
  }
  hanging(parent,gateX,-4.05,-31.3,-Math.PI/2,3.4,.62,
    exitFace('↑','改札・北口','Gates · North Exit'),-2.34,
    exitFace('↑','のりば','Platforms'))
}

function kiosk(parent:T.Group) {
  const g=group(parent,hall.west,0,-31.3,Math.PI/2)
  // Open station kiosk: lit fascia, shelves of papers and drinks behind a
  // counter, a fridge at one end and a shutter box above it all.
  box(g,darkSteel,0,G+3.05,.12,3.6,.34,.5)
  const fascia=signMaterial(1280,220,c=>{
    rect(c,'#174a3a',0,0,1280,220)
    txt(c,'高円寺売店',430,112,104,white)
    txt(c,'KIOSK',980,112,72,'#f2c14e')
  },1.0)
  sheet(g,fascia,0,G+2.72,.3,3.4,.58)
  box(g,paint(0x2a2d2b,.7,.1,.04),0,G+1.35,-.05,3.4,2.2,.12)
  const rand=random(1234)
  const goods=[0x9a5a44,0x4a6472,0xc2a878,0x5a7260,0xd8d0bc,0xa88a8e,0x66586e,0x4e7276]
  for(let shelf=0;shelf<3;shelf++) {
    const y=G+.95+shelf*.52
    box(g,steel,-.25,y-.06,.18,2.5,.035,.3)
    for(let i=0;i<34;i++) {
      const x=-1.44+i*.072
      if(rand()<.12)continue
      const cover=box(g,paint(goods[Math.floor(rand()*goods.length)],.7,.01,.05),
        x,y+.1+rand()*.025,.18,.055,.2+rand()*.09,.14,0,(rand()-.5)*.12,0)
      box(g,paint(0xe6e0d0,.8,0,.04),x,y+.16+rand()*.02,.255,.04,.07,.006,0,cover.rotation.y,0)
    }
  }
  // Newspaper rack and the fridge, still humming at sunset.
  for(let i=0;i<4;i++)
    box(g,paint(0xe8e2d0,.8,0,.08),-1.15+i*.3,G+.62,.38,.26,.36,.02,-.32,0,0)
  slab(g,paint(0xd8dcd6,.35,.4),1.32,G+1.02,.22,.72,2.04,.5,.03)
  const drinks=label(384,640,c=>{
    rect(c,'#cfe8ec',0,0,384,640)
    for(let row=0;row<5;row++) {
      rect(c,'#8fa8ac',0,96+row*118,384,8)
      for(let i=0;i<6;i++) {
        c.fillStyle=['#d84a2a','#2a6ad8','#f2c14e','#3a9a5a','#e88ca0','#f0f0e8'][(i+row)%6]
        c.beginPath(); c.roundRect(18+i*62,20+row*118,38,78,9); c.fill()
        rect(c,'#ffffffaa',24+i*62,44+row*118,26,22)
      }
    }
  },.75)
  sheet(g,drinks,1.32,G+1.12,.475,.6,1.7)
  slab(g,paint(0x8a6a4a,.6,.05,.05),-.15,G+.48,.42,2.7,.96,.42,.02)
  box(g,darkSteel,-.15,G+.99,.42,2.78,.05,.5)
  box(g,darkSteel,.55,G+1.18,.38,.34,.32,.3)
  box(g,paint(0xbfe3ea,.25,.1,1.2),.55,G+1.24,.54,.26,.18,.012,-.18,0,0)
  for(const x of [-1.1,-.7,.95])ball(g,paint(0xf2c14e,.5,0,.15),x,G+1.08,.42,.07,.05,.07)
}

function ticketMachines(parent:T.Group) {
  const g=group(parent,7.1,0,hall.north,Math.PI)
  const screen=label(384,300,c=>{
    rect(c,'#dfeef2',0,0,384,300)
    rect(c,'#174a6a',0,0,384,58)
    txt(c,'きっぷ・チャージ',192,30,34,white)
    const fares=['180','210','260','320','410','520']
    fares.forEach((fare,i)=>{
      const x=24+(i%3)*118, y=82+Math.floor(i/3)*92
      rect(c,'#ffffff',x,y,104,76,10)
      rect(c,'#174a6a',x,y,104,10,5)
      txt(c,fare,x+52,y+44,44,ink)
    })
    txt(c,'English',330,272,26,'#174a6a')
  },1.1)
  for(const x of [-.62,0,.62]) {
    slab(g,paint(0x3d6a72,.38,.45),x,G+.92,.22,.56,1.84,.42,.03)
    box(g,darkSteel,x,G+.06,.24,.6,.12,.48)
    sheet(g,screen,x,G+1.38,.435,.44,.35)
    box(g,rubber,x-.14,G+1.02,.44,.18,.025,.02)
    rod(g,paint(0x35c4e8,.25,.1,2),x+.16,G+1.02,.44,x+.16,G+1.02,.46,.055,16)
    box(g,darkSteel,x,G+.62,.44,.4,.22,.03)
    box(g,rubber,x,G+.66,.46,.3,.035,.02)
    box(g,paint(0xf2c14e,.4,.1,.6),x+.2,G+1.78,.3,.12,.06,.1)
  }
  // Fare table and line map between the machines and the gates.
  const fares=label(900,620,c=>{
    rect(c,'#f2eee0',0,0,900,620)
    rect(c,'#174a3a',0,0,900,76)
    txt(c,'運賃表　Fares',450,40,46,white)
    const stops=['中野','新宿','東京','荻窪','吉祥寺','立川','高尾','三鷹']
    stops.forEach((stop,i)=>{
      const x=36+(i%4)*214, y=112+Math.floor(i/4)*190
      rect(c,'#ffffff',x,y,190,160,8)
      txt(c,stop,x+95,y+52,52,ink)
      txt(c,String(180+i*55)+'円',x+95,y+126,44,'#b42318')
    })
    rect(c,'#e85d14',36,540,828,16)
    for(let i=0;i<11;i++){c.beginPath();c.arc(60+i*78,548,13,0,Math.PI*2);c.fillStyle='#fff';c.fill();c.strokeStyle='#333';c.stroke()}
    txt(c,'高円寺',372,600,34,ink)
  },.35)
  framed(parent,3.6,G+1.75,hall.north-.04,Math.PI,1.9,1.3,fares)
}

function hallFurniture(parent:T.Group) {
  kiosk(parent)
  ticketMachines(parent)
  // Vending machine, bins and a bench along the south wall.
  const g=group(parent,-1.2,0,hall.south,0)
  slab(g,paint(0xb42318,.38,.35),-.35,G+.95,.3,1.05,1.9,.58,.035)
  const drinks=label(512,860,c=>{
    rect(c,'#20262a',0,0,512,860)
    const rand=random(606)
    // Lit cabinet: bottles with labels and caps, price strips, sold-out
    // lamps, then the payment column and the delivery flap below.
    rect(c,'#cfe0e2',20,20,326,560)
    const brands=['#b44a2a','#2a5a8a','#d8b84a','#3a7a4a','#e8e2d4','#7a3a5e']
    for(let row=0;row<4;row++) {
      const y=150+row*138
      rect(c,'#8a969a',20,y,326,8)
      rect(c,'#1c2126',20,y+8,326,30)
      for(let i=0;i<6;i++) {
        const x=38+i*52, col=brands[(i+row*2)%6]
        if(!(row===2 && i===4)) {
          c.fillStyle=col
          c.beginPath();c.roundRect(x,y-104,34,104,9);c.fill()
          rect(c,'#1c2126',x+10,y-118,14,16)
          rect(c,'#f2eee2',x+3,y-78,28,42)
          rect(c,col,x+7,y-70,20,7);rect(c,'#5a554c',x+7,y-56,20,4);rect(c,'#5a554c',x+7,y-48,14,4)
          c.fillStyle='rgba(255,255,255,.4)';c.fillRect(x+4,y-100,6,96)
        }
        rect(c,row===2&&i===4?'#d84a2a':'#35c4e8',x+4,y+15,26,14)
        txt(c,String(130+((i+row)%4)*20),x+17,y+23,17,white)
      }
    }
    c.fillStyle='rgba(210,230,240,.16)'
    c.beginPath();c.moveTo(90,580);c.lineTo(230,20);c.lineTo(290,20);c.lineTo(170,580);c.fill()
    rect(c,'#10151a',20,620,326,200,12)
    rect(c,'#2c343a',40,648,286,120,8)
    txt(c,'お買い上げありがとうございます',183,800,19,'#8a969a')
    txt(c,'つめた〜い',430,72,40,white)
    rect(c,'#35c4e8',386,118,88,54,8)
    txt(c,'IC',430,146,34,'#10303c')
    rect(c,'#10151a',386,196,88,26)
    for(let i=0;i<3;i++){c.beginPath();c.arc(404+i*28,264,11,0,Math.PI*2);c.fillStyle='#9aa0a4';c.fill()}
    rect(c,'#10151a',386,306,88,120,8)
    rect(c,'#d8b84a',402,326,56,10)
    for(let i=0;i<30;i++){c.fillStyle=`rgba(0,0,0,${rand()*.25})`;c.fillRect(rand()*512,760+rand()*100,rand()*30,rand()*5)}
  },.85)
  sheet(g,drinks,-.35,G+1.05,.6,.92,1.55)
  for(const x of [.45,.85]) {
    rod(g,paint(0x3d4440,.5,.4),x,G,.28,x,G+.78,.28,.17,14)
    rod(g,darkSteel,x,G+.78,.28,x,G+.84,.28,.18,14)
  }
  const bench=group(parent,3.4,0,hall.south+.32,0)
  for(const s of [-1,1])box(bench,darkSteel,s*.72,G+.2,0,.08,.4,.46)
  for(let i=0;i<4;i++)box(bench,paint(0xc47134,.55,.05,.05),0,G+.45,-.18+i*.12,1.7,.045,.09)
  for(let i=0;i<2;i++)box(bench,paint(0xc47134,.55,.05,.05),0,G+.68+i*.17,-.24,1.7,.1,.035,-.12,0,0)
  // Posters, a clock, cameras and the small stuff walls collect.
  framed(parent,.4,G+1.72,hall.south+.04,0,.86,1.2,poster(1))
  framed(parent,1.5,G+1.72,hall.south+.04,0,.86,1.2,poster(3))
  framed(parent,6.7,G+1.72,hall.south+.04,0,.86,1.2,poster(0))
  framed(parent,hall.west+.04,G+1.72,-29.1,Math.PI/2,.86,1.2,poster(2))
  const dial=label(384,384,c=>{
    c.beginPath();c.arc(192,192,188,0,Math.PI*2);c.fillStyle='#eef2e8';c.fill()
    for(let i=0;i<60;i++) {
      const a=i*Math.PI/30
      rect(c,ink,190+Math.sin(a)*172,190-Math.cos(a)*172,i%5?3:6,i%5?8:18)
    }
    c.strokeStyle=ink;c.lineCap='round'
    c.lineWidth=13;c.beginPath();c.moveTo(192,192);c.lineTo(192+84*Math.sin(5.4/12*6.28),192-84*Math.cos(5.4/12*6.28));c.stroke()
    c.lineWidth=8;c.beginPath();c.moveTo(192,192);c.lineTo(192+138*Math.sin(24/60*6.28),192-138*Math.cos(24/60*6.28));c.stroke()
  },.55)
  dial.alphaTest=.5
  const clock=group(parent,2.4,0,-31.3)
  rod(clock,steel,0,-2.34,0,0,-3.5,0,.018)
  rod(clock,darkSteel,0,-3.82,-.07,0,-3.82,.07,.34,36)
  for(const s of [-1,1])sheet(clock,dial,0,-3.82,s*.075,.64,.64,s>0?0:Math.PI)
  for(const [x,z,ry] of [[-3.1,-28.3,.7],[8.2,-34.3,-2.2],[8.2,-28.3,2.6]] as const) {
    const cam=group(parent,x,-3.1,z,ry)
    rod(cam,steel,0,.7,0,0,.08,0,.014)
    slab(cam,cream,0,0,.08,.11,.11,.3,.025,.42,0,0)
    ball(cam,rubber,0,-.06,.22,.042,.042,.03)
  }
  // Tactile paving from the stair foot, through the middle lane, and out.
  const tactile=paint(0xe0ab26,.55,.05,.08)
  for(let z=-28.35;z>=-31.35;z-=.3)box(parent,tactile,0,G+.008,z,.3,.016,.29)
  for(let x=.15;x<=8.6;x+=.3)box(parent,tactile,x,G+.008,-31.35,.29,.016,.3)
  for(let i=0;i<5;i++)for(let j=0;j<5;j++)
    ball(parent,tactile,-.12+i*.06,G+.02,-31.47+j*.06,.013,.008,.013)
}

function concourse(root:T.Group) {
  const g=group(root,0,0,0)
  const floor=concrete('concrete_floor',0xbcd8ff,.68,.6,'floor')
  paving(g,floor,(hall.west+hall.east)/2,(hall.north+hall.south)/2,
    hall.east-hall.west+.6,hall.north-hall.south+.6,3.54,G+.002)
  // Ceiling slab and the viaduct structure below it. The beams run where
  // the platform edge and the track actually sit overhead.
  box(g,concretePaint,(hall.west+hall.east)/2,-2.28,(hall.north+hall.south)/2,12.6,.14,6.7)
  for(const x of [-2.6,1.6,4.25,6.9]) {
    box(g,girder,x,-2.62,-31.3,.42,.58,7.0)
    box(g,darkSteel,x,-2.95,-31.3,.58,.09,7.0)
    for(let z=-34.4;z<=-28.2;z+=.78)box(g,darkSteel,x,-2.62,z,.5,.44,.07)
  }
  for(const z of [-33.7,-31.3,-28.9])box(g,girder,2.55,-2.72,z,12.2,.4,.36)
  for(const z of [-32.6,-30.1]) {
    rod(g,rubber,-3.4,-2.52,z,8.5,-2.52,z,.045,8)
    rod(g,steel,-3.4,-2.66,z+.14,8.5,-2.66,z+.14,.03,8)
    for(let x=-3;x<8.4;x+=1.4)box(g,darkSteel,x,-2.48,z+.07,.06,.22,.3)
  }
  // North wall either side of the stair mouth, south and west walls, and
  // the east wall with the exit cut through it.
  wall(g,(hall.west-1.1)/2,hall.north,Math.PI,Math.abs(hall.west+1.1))
  wall(g,(1.1+hall.east)/2,hall.north,Math.PI,hall.east-1.1)
  box(g,concretePaint,0,-3.4,hall.north-.12,2.2,2.2,.28)
  wall(g,(hall.west+hall.east)/2,hall.south,0,hall.east-hall.west,true)
  wall(g,hall.west,(hall.north+hall.south)/2,Math.PI/2,hall.north-hall.south)
  wall(g,hall.east,(hall.south+exitOpening.south)/2,-Math.PI/2,exitOpening.south-hall.south)
  wall(g,hall.east,(exitOpening.north+hall.north)/2,-Math.PI/2,hall.north-exitOpening.north)
  // Header, glass sidelights and the open portal itself.
  box(g,concretePaint,hall.east,-3.32,(exitOpening.north+exitOpening.south)/2,.3,1.96,4.3)
  const glass=new T.MeshStandardMaterial({color:0xb8ccc6,roughness:.1,metalness:.25,transparent:true,opacity:.3,side:T.DoubleSide})
  for(const z of [exitOpening.south+.28,exitOpening.north-.28]) {
    box(g,glass,hall.east,G+1.55,z,.03,3.1,.56)
    box(g,darkSteel,hall.east,G+3.12,z,.09,.08,.62)
    box(g,darkSteel,hall.east,G+.05,z,.09,.1,.62)
    rod(g,steel,hall.east,G,z+(z<-31?.3:-.3),hall.east,G+3.15,z+(z<-31?.3:-.3),.035,10)
  }
  box(g,darkSteel,hall.east,-4.32,-31.1,.22,.14,4.4)
  const portal=exitFace('↑','北口','North Exit')
  sheet(g,portal,hall.east-.17,-3.85,-31.1,2.6,.65,-Math.PI/2)
  // Roller shutter housing and air curtain over the opening.
  rod(g,steel,hall.east+.05,-4.18,exitOpening.south,hall.east+.05,-4.18,exitOpening.north,.11,12)
  column(g,1.6,-33.7)
  column(g,1.6,-28.9)
  ceilingLights(g)
  gates(g)
  hallFurniture(g)
  hanging(g,7.0,-4.0,-31.1,-Math.PI/2,2.2,.55,
    exitFace('↑','北口・駐輪場','North Exit · Bicycles'),-2.34,
    exitFace('↑','改札','Gates'))
}

// Shopfronts under the viaduct, painted as whole fronts the way the city
// facades are: fascia, lit interior, mullions, door and the clutter that
// collects at pavement level.
function shopfront(kind:number) {
  const shops=[
    ['#174a3a','#f2c14e','喫茶 そら','COFFEE SORA','#e8c890','自家焙煎 · 軽食'],
    ['#8a2418','#f6e8d0','らーめん 高円寺','RAMEN','#e0a060','旨辛味噌 · 年中無休'],
    ['#174a6a','#ffffff','コンビニ まる','MART 24','#d8ecec','24時間 · ATM'],
    ['#e8e4da','#1a7a4a','くすりの さかえ','PHARMACY','#e4f0e2','処方せん受付'],
    ['#4a3a28','#f2d8a8','パン工房 むぎ','BAKERY','#ecd0a0','焼きたて · 7時から'],
    ['#2b2440','#e88ca0','レコード 純情','RECORDS','#c8b8d8','中古盤 · 買取'],
  ]
  if(kind<0) return label(1024,704,c=>{
    rect(c,'#6a6e6a',0,0,1024,704)
    rect(c,'#54483a',0,0,1024,118)
    txt(c,'貸店舗',512,62,72,'#c8c0b0')
    const rand=random(77)
    for(let y=132;y<680;y+=24){
      rect(c,'#7d827d',34,y,956,16);rect(c,'#565a56',34,y+16,956,6)
      rect(c,'#ffffff18',34,y,956,3)
    }
    for(let i=0;i<120;i++){c.fillStyle=`rgba(60,50,38,${rand()*.25})`;c.fillRect(rand()*1024,500+rand()*204,rand()*40,rand()*5)}
    for(let i=0;i<9;i++) {
      c.save();c.translate(100+rand()*830,230+rand()*330);c.rotate((rand()-.5)*.16)
      rect(c,['#e8e0cc','#d8c8a8','#c8d8e0'][i%3],-54,-76,108,152)
      rect(c,'#8a4a3a',-54,-76,108,36)
      for(let j=0;j<6;j++)rect(c,'#5a554c',-40,-24+j*16,80-rand()*30,5)
      c.restore()
    }
    rect(c,'#33362f',0,682,1024,22)
  },.04)
  const [fascia,accent,name,latin,glow,note]=shops[kind%shops.length]
  return label(1024,704,c=>{
    const rand=random(300+kind*61)
    rect(c,'#33363a',0,0,1024,704)
    // Fascia with the name, a small line of what the shop does, and wear.
    rect(c,fascia,0,0,1024,128)
    rect(c,'#00000038',0,112,1024,16)
    c.textAlign='left';c.fillStyle=accent
    c.font='700 74px "Yu Gothic",Meiryo,sans-serif';c.fillText(name,42,82)
    c.font='700 34px Arial,sans-serif';c.fillText(latin,760,62)
    c.font='500 27px "Yu Gothic",Meiryo,sans-serif';c.fillText(note,760,104)
    c.textAlign='center'
    for(let i=0;i<160;i++){c.fillStyle=`rgba(0,0,0,${rand()*.18})`;c.fillRect(rand()*1024,rand()*128,rand()*30,rand()*4)}
    // Interior: warm depth, back shelves crowded with small stock, a
    // counter in front, pendant lamps, then glass over everything.
    const depth=c.createLinearGradient(0,144,0,656)
    depth.addColorStop(0,'#2e2620');depth.addColorStop(.45,glow);depth.addColorStop(1,'#4a3a2c')
    c.fillStyle=depth;c.fillRect(36,144,700,512)
    c.globalAlpha=.5;c.fillStyle='#241c16';c.fillRect(36,144,700,54);c.globalAlpha=1
    for(let shelf=0;shelf<4;shelf++) {
      const y=272+shelf*92
      rect(c,'#3a2c20',58,y,656,10)
      rect(c,'#6a5238',58,y-4,656,4)
      let x=66
      while(x<700) {
        const w=10+rand()*20, h=34+rand()*44
        if(rand()>.1) {
          c.fillStyle=['#8a4a34','#345a66','#c2a05a','#4a6644','#d8d0bc','#6a4a5e','#a86a3a','#2e3a44'][Math.floor(rand()*8)]
          c.fillRect(x,y-h,w,h)
          c.fillStyle='rgba(255,244,220,.75)';c.fillRect(x+2,y-h+7,w-4,9)
          c.fillStyle='rgba(0,0,0,.28)';c.fillRect(x+w-4,y-h,4,h)
        }
        x+=w+3+rand()*7
      }
    }
    rect(c,'#33281e',90,566,560,90)
    rect(c,'#6a5238',82,556,576,14)
    for(let i=0;i<12;i++){
      c.fillStyle=['#d8d0bc','#8a4a34','#345a66','#c2a05a'][i%4]
      c.fillRect(120+i*44,522-rand()*10,26,36)
    }
    for(let i=0;i<4;i++) {
      const x=150+i*165
      rect(c,'#1c1712',x-2,144,4,44)
      c.beginPath();c.arc(x,212,30,0,Math.PI*2);c.fillStyle='#ffedb8';c.fill()
      c.beginPath();c.arc(x,212,52,0,Math.PI*2);c.fillStyle='rgba(255,220,150,.18)';c.fill()
      c.beginPath();c.moveTo(x-34,196);c.lineTo(x+34,196);c.lineTo(x+14,168);c.lineTo(x-14,168);c.fillStyle='#24282c';c.fill()
    }
    // Posters taped inside the glass, prices, and a menu board.
    for(const [x,y,w,h,col] of [[74,470,86,116,'#e8e0cc'],[596,452,96,128,'#d84a2a'],[176,492,64,84,'#d8e4e8']] as const) {
      rect(c,col,x,y,w,h)
      rect(c,'#24282c',x,y,w,22)
      for(let j=0;j<5;j++)rect(c,'#5a554c',x+9,y+36+j*14,w-18-rand()*22,5)
    }
    for(const x of [36,210,384,558,728])rect(c,'#22262a',x,138,11,524)
    rect(c,'#22262a',30,138,712,11);rect(c,'#22262a',30,650,712,12)
    c.fillStyle='rgba(210,230,240,.13)'
    c.beginPath();c.moveTo(150,656);c.lineTo(380,144);c.lineTo(470,144);c.lineTo(270,656);c.fill()
    c.beginPath();c.moveTo(520,656);c.lineTo(680,144);c.lineTo(716,144);c.lineTo(580,656);c.fill()
    // Door: glass, curtain, hours, and the step worn by customers.
    rect(c,'#1e2226',772,144,216,512)
    rect(c,'#4a4038',792,168,176,300)
    rect(c,fascia,792,168,176,150)
    for(let i=0;i<4;i++)rect(c,'#00000030',792+i*44,168,4,150)
    txt(c,'営業中',880,246,56,accent)
    rect(c,'#ece5d4',816,356,128,86)
    for(let j=0;j<4;j++)rect(c,'#5a554c',830,374+j*17,100-rand()*30,6)
    rect(c,'#9aa0a4',786,452,10,92)
    rect(c,'#2c2f2c',0,678,1024,26)
    for(let i=0;i<220;i++){c.fillStyle=`rgba(40,34,26,${rand()*.3})`;c.fillRect(rand()*1024,620+rand()*84,rand()*36,rand()*5)}
  },.5)
}

function frontage(root:T.Group) {
  const g=group(root,0,0,0)
  const top=-2.18
  // Wall either side of the entrance, running far enough along the street
  // that the viaduct never floats in anything the player can see.
  for(const [z1,z2] of [[-76,exitOpening.south],[exitOpening.north,18]] as const) {
    box(g,concretePaint,8.32,(G+top)/2,(z1+z2)/2,.34,top-G,z2-z1)
    sheet(g,concreteWall(z2-z1),8.495,(G+top)/2,(z1+z2)/2,z2-z1,top-G,Math.PI/2)
    box(g,darkSteel,8.5,G+.14,(z1+z2)/2,.06,.28,z2-z1)
  }
  box(g,girder,8.48,-2.32,-29,.5,.3,96)
  const fronts=[0,1,2,-1,3,4,5,-1,2,0,4,1,-1,5,3]
  let bay=0
  for(let z=-73.5;z<15;z+=5.5,bay++) {
    if(z+5.5>exitOpening.south-.4 && z<exitOpening.north+.4)continue
    const width=4.7
    sheet(g,shopfront(fronts[bay%fronts.length]),8.51,G+1.62,z+2.75,width,3.24,Math.PI/2)
    // Awning or sign box over some of the fronts.
    if(bay%3===1) {
      const awning=box(g,paint([0x8a2418,0x174a3a,0x2b2440][bay%3],.75,.02),
        8.95,G+2.62,z+2.75,.95,.05,4.4,0,0,.32)
      awning.position.y=G+2.55
      for(const s of [-1,1])rod(g,steel,8.55,G+2.95,z+2.75+s*2.1,9.35,G+2.42,z+2.75+s*2.1,.014,6)
    }
    if(bay%4===2) {
      box(g,darkSteel,8.85,G+2.5,z+5.1,.62,1.5,.1)
      const blade=signMaterial(160,640,c=>{
        rect(c,'#20262a',0,0,160,640)
        ;[...'営業中・高円寺'].forEach((char,i)=>txt(c,char,80,70+i*82,66,'#ffd98a'))
      },1.2)
      for(const s of [-1,1])sheet(g,blade,8.85,G+2.5,z+5.1+s*.056,.5,1.42,s>0?0:Math.PI)
    }
  }
  for(let z=-76;z<=18;z+=5.5) {
    if(z>exitOpening.south && z<exitOpening.north)continue
    slab(g,cream,8.55,(G+top)/2,z,.42,top-G,.5,.02)
    box(g,teal,8.57,G+1.1,z,.46,2.2,.54)
    box(g,darkSteel,8.57,G+.08,z,.5,.16,.6)
    box(g,girder,8.55,-2.5,z,.8,.36,.95)
  }
  // The entrance itself: name band, canopy with lights under it, and the
  // notice boards commuters actually stop at.
  const name=signMaterial(1600,300,c=>{
    rect(c,'#f0f4ef',0,0,1600,300)
    rect(c,'#208238',0,232,1600,68)
    rect(c,'#f06415',44,36,150,150,18)
    rect(c,'#fafbf3',58,50,122,122,10)
    txt(c,'JC',119,92,46,ink)
    txt(c,'07',119,146,66,ink)
    c.textAlign='left';c.fillStyle=ink
    c.font='700 128px "Yu Gothic",Meiryo,sans-serif'
    c.fillText('高円寺駅',250,128)
    c.font='700 84px "Yu Gothic",Meiryo,sans-serif'
    c.fillText('北口',820,128)
    c.font='700 52px Arial,sans-serif'
    c.fillText('Kōenji Station · North Entrance',252,214)
    c.textAlign='center'
  },.9)
  box(g,darkSteel,8.62,-3.28,-31.1,.18,1.06,5.6)
  sheet(g,name,8.72,-3.28,-31.1,5.4,1.0,Math.PI/2)
  const canopy=box(g,paint(0x3d4a4c,.45,.5),9.35,-4.08,-31.1,1.85,.09,6.2,0,0,.045)
  canopy.castShadow=true
  box(g,paint(0xe85d14,.45,.2),10.26,-4.16,-31.1,.07,.16,6.2)
  for(let z=-33.8;z<=-28.4;z+=1.08)box(g,lampGlow,9.5,-4.17,z,.9,.035,.16)
  for(const s of [-1,1]) {
    rod(g,steel,8.6,-2.6,-31.1+s*2.8,10.15,-4.02,-31.1+s*2.8,.02,8)
    rod(g,steel,10.15,-4.1,-31.1+s*2.8,10.15,G,-31.1+s*2.8,.045,12)
    box(g,darkSteel,10.15,G+.28,-31.1+s*2.8,.13,.56,.13)
  }
  framed(g,8.54,G+1.65,-34.15,Math.PI/2,.9,1.25,poster(3))
  framed(g,8.54,G+1.65,-28.05,Math.PI/2,.9,1.25,poster(1))
}

// Planters get the same leaf planes as the street trees, clipped short.
// Solid foliage blobs would read as toys next to the rest of the city.
let planting:ReturnType<typeof avenue>|undefined
function shrub(parent:T.Group,x:number,y:number,z:number,scale=1) {
  planting??=avenue(parent,random(5150))
  planting(x,y-.55*scale,z,1.5*scale)
}

function stand(parent:T.Group,x:number,z:number) {
  const g=group(parent,x,0,z)
  for(const s of [-1,1]) {
    rod(g,steel,s*.42,G,0,s*.42,G+.72,0,.024,10)
    box(g,darkSteel,s*.42,G+.025,0,.16,.05,.16)
  }
  rod(g,steel,-.42,G+.72,0,.42,G+.72,0,.024,10)
  rod(g,steel,-.3,G+.38,0,.3,G+.38,0,.013,8)
  return g
}

function forecourtScene(root:T.Group) {
  const g=group(root,0,0,0)
  const pavingMat=concrete('concrete_floor_worn_001',0xe4e2d4,.98,.74,'edge')
  paving(g,pavingMat,(forecourt.west+forecourt.east)/2,(forecourt.north+forecourt.south)/2,
    forecourt.east-forecourt.west,forecourt.north-forecourt.south,2.32,G+.025)
  const curb=paint(0xb7b4ae,.8,.03)
  box(g,curb,forecourt.east+.07,G+.045,-31,.16,.13,14.2)
  for(const z of [forecourt.north-.07,forecourt.south+.07])
    box(g,curb,(forecourt.west+forecourt.east)/2,G+.045,z,5.3,.13,.16)
  // Bollards where the forecourt meets the road, with a dropped kerb and
  // a crossing in front of the entrance.
  for(let z=-37.4;z<=-24.6;z+=1.85) {
    if(z>-32.6 && z<-29.6)continue
    rod(g,darkSteel,13.42,G,z,13.42,G+.72,z,.075,12)
    rod(g,cream,13.42,G+.58,z,13.42,G+.68,z,.079,12)
    ball(g,darkSteel,13.42,G+.74,z,.075,.045,.075)
  }
  for(let i=0;i<7;i++)box(g,paint(0xd8d5c3,.8),14.15+i*.62,G+.012,-31.1,.37,.018,2.6)
  // Planters and a small tree on the north side, benches facing the street.
  for(const [x,z,w] of [[10.2,-26.2,2.2],[12.7,-26.2,1.5]] as const) {
    slab(g,concretePaint,x,G+.28,z,w,.56,.85,.03)
    box(g,paint(0x3a3128,.95),x,G+.58,z,w-.14,.06,.72)
    shrub(g,x-w/4,G+.6,z,1)
    shrub(g,x+w/4,G+.6,z,.85)
  }
  planting??=avenue(g,random(5150))
  planting(9.05,G+.3,-24.7,5.6)
  slab(g,concretePaint,9.05,G+.22,-24.7,.95,.44,.95,.03)
  for(const z of [-27.6,-25.2]) {
    const bench=group(g,12.55,0,z,-Math.PI/2)
    for(const s of [-1,1])box(bench,darkSteel,s*.72,G+.2,0,.08,.4,.46)
    for(let i=0;i<4;i++)box(bench,paint(0x8a6a4a,.65,.03),0,G+.45,-.18+i*.12,1.7,.045,.09)
    for(let i=0;i<2;i++)box(bench,paint(0x8a6a4a,.65,.03),0,G+.68+i*.17,-.24,1.7,.1,.035,-.12,0,0)
  }
  // Lamp and neighbourhood map where people come out of the station.
  const post=group(g,12.9,0,-30.4)
  rod(post,darkSteel,0,G,0,0,G+4.4,0,.055,12)
  box(post,darkSteel,0,G+.3,0,.24,.6,.24)
  for(const s of [-1,1]) {
    rod(post,darkSteel,0,G+4.3,0,s*.75,G+4.62,0,.03,8)
    slab(post,darkSteel,s*.82,G+4.6,0,.62,.09,.24,.03)
    box(post,lampGlow,s*.82,G+4.54,0,.52,.035,.17)
  }
  const map=label(640,760,c=>{
    rect(c,'#ece7d8',0,0,640,760)
    rect(c,'#208238',0,0,640,84)
    txt(c,'高円寺駅 北口案内',320,44,46,white)
    const rand=random(818)
    for(let i=0;i<34;i++)rect(c,'#d8d2c0',rand()*600,110+rand()*600,30+rand()*90,22+rand()*60)
    c.strokeStyle='#fdfcf6';c.lineWidth=26
    for(const y of [240,420,600]){c.beginPath();c.moveTo(0,y);c.lineTo(640,y-40);c.stroke()}
    for(const x of [150,340,520]){c.beginPath();c.moveTo(x,100);c.lineTo(x-50,760);c.stroke()}
    c.strokeStyle='#e85d14';c.lineWidth=13
    c.beginPath();c.moveTo(0,430);c.lineTo(640,390);c.stroke()
    rect(c,'#208238',250,382,150,54,8)
    txt(c,'高円寺駅',325,410,38,white)
    c.beginPath();c.arc(325,470,17,0,Math.PI*2);c.fillStyle='#b42318';c.fill()
    txt(c,'現在地',325,516,32,'#b42318')
    txt(c,'純情商店街 →',470,300,34,ink)
    txt(c,'駐輪場',180,540,32,ink)
  },.28)
  const board=group(g,12.45,0,-28.6,.55)
  for(const s of [-1,1])rod(board,steel,s*.42,G,0,s*.42,G+1.15,0,.03,8)
  box(board,darkSteel,0,G+1.35,-.04,1.06,1.3,.07)
  sheet(board,map,0,G+1.35,.002,.96,1.18)
  // Bicycle parking on the south side: painted bays, stands, other
  // people's bicycles, and one space that belongs to the player.
  const line=paint(0xd8d5c3,.8)
  for(let z=-34.5;z>=-37.9;z-=.8)box(g,line,11,G+.038,z,3.6,.012,.07)
  for(const x of [9.2,12.8])box(g,line,x,G+.038,-36.2,.07,.012,3.5)
  for(const z of [-35.28,-36.08,-36.88,-37.68])stand(g,11,z)
  const cycleSign=signMaterial(420,520,c=>{
    rect(c,'#174a6a',0,0,420,520)
    c.strokeStyle='#ffffff';c.lineWidth=17
    for(const x of [112,308]){c.beginPath();c.arc(x,330,72,0,Math.PI*2);c.stroke()}
    c.beginPath()
    c.moveTo(112,330);c.lineTo(188,214);c.lineTo(292,214);c.lineTo(308,330)
    c.lineTo(205,330);c.lineTo(188,214);c.moveTo(170,196);c.lineTo(216,196)
    c.moveTo(292,214);c.lineTo(282,182);c.lineTo(326,182);c.stroke()
    txt(c,'駐輪場',210,82,82,white)
    txt(c,'BICYCLE PARKING',210,478,34,white)
  },.7)
  rod(g,steel,9.0,G,-34.3,9.0,G+2.3,-34.3,.035,10)
  box(g,darkSteel,9.0,G+2.05,-34.3,.72,.9,.05,0,.5,0)
  sheet(g,cycleSign,9.02,G+2.05,-34.26,.66,.84,.5)
  // Bicycles stand side by side facing the road, the way a Tokyo rack
  // actually fills up. The front space is the player's.
  const parked:[number,number,number,boolean][]=[
    [-35.7,0,0x7a2a22,false],[-36.5,Math.PI,0x2a4a6a,true],
    [-37.3,0,0x3a3d3a,false],
  ]
  for(const [z,ry,color,crate] of parked) {
    const bike=buildBicycle({color,crate,basket:!crate})
    bike.group.position.set(11,G+.025,z)
    bike.group.rotation.y=ry+(z%1)*.1
    bike.steer.rotation.y=.42
    g.add(bike.group)
  }
  // One more locked to the frontage railings, out of the bays.
  const stray=buildBicycle({color:0xb8b0a0})
  stray.group.position.set(9.1,G+.025,-37.2)
  stray.group.rotation.y=Math.PI/2
  stray.steer.rotation.y=-.5
  g.add(stray.group)
}

export async function buildExitRoute(root:T.Group) {
  printed=await posters()
  const g=new T.Group()
  g.name='高円寺・北口'
  root.add(g)
  stairs(g)
  concourse(g)
  frontage(g)
  forecourtScene(g)
}
