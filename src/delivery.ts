import * as T from 'three'
import { ball, box, paint, rod, slab } from './parts'
import { group } from './stationArt'
import { buildBicycle, collapse } from './bicycle'
import { createRider, type Pose } from './rider'
import { bicycleStand, streetLevel } from './navigation'
import { transit } from './transit'
import type { walker } from './walk'

// The first delivery task: find the bicycle outside the north exit,
// remember the code, open the lock and get on. The bicycle and courier
// live in the present-day scene only, which is why the objective sends a
// player standing in the ruins back to 2026 first.
const CODE='1207'
const V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)

const messages={
  en:{
    kicker:'DELIVERY 01 · KŌENJI', title:'Pick up your delivery bicycle',
    platform:'Take the exit stairs ahead of you, under the yellow sign.',
    stairs:'Keep going down. The concourse is at the foot of the stairs.',
    hall:'Cross the concourse and go through the ticket gates.',
    gates:'Head out through the north exit.',
    outside:'Your bicycle is in the parking bays on your left.',
    near:'That’s yours — teal, with the orange delivery box.',
    futureTitle:'Your bicycle is in 2026',
    future:'A hundred years is a long time to leave a lock. Press T to return.',
    doneKicker:'DELIVERY 01 · COMPLETE', doneTitle:'You’re on the bicycle',
    done:'Drag to look around Kōenji at sunset.',
    unlock:'Unlock your bicycle', getOn:'Get on your bicycle', skip:'Skip',
    thoughtWho:'YOU — THINKING',
    thought:'“I think the code was 1207...”',
    thoughtNote:'The combination lock has been sitting in the cold since this morning. The dials will be stiff.',
    enterCode:'Enter the code', notYet:'Not yet',
    lockTitle:'Combination lock', lockSub:'Four digits. The dials click as they turn.',
    lockHint:'Enter the four-digit code.',
    wrong:'That wasn’t it. The lock doesn’t budge — try again.',
    correct:'Click. That’s the one.',
    cancel:'Step back', unlockButton:'Unlock', clear:'Clear',
    completeTitle:'Task complete — you’re on the bike',
    complete:'Delivery box empty, light on, Kōenji turning gold around you. The next delivery can wait until you’re ready. Drag to look around.',
    dismount:'Get off', restart:'Restart',
  },
  ja:{
    kicker:'配達 01 · 高円寺', title:'配達用の自転車を受け取る',
    platform:'黄色い案内の下、正面の出口階段を下りましょう。',
    stairs:'そのまま下へ。改札フロアは階段の先です。',
    hall:'コンコースを横切り、改札を通りましょう。',
    gates:'北口から駅の外へ。',
    outside:'自転車は左側の駐輪スペースにあります。',
    near:'あれです。ティール色に、オレンジの配達ボックス。',
    futureTitle:'自転車は2026年にあります',
    future:'百年も鍵をかけたままは長すぎます。Tで戻りましょう。',
    doneKicker:'配達 01 · 完了', doneTitle:'自転車に乗りました',
    done:'ドラッグで夕方の高円寺を見回せます。',
    unlock:'自転車の鍵を開ける', getOn:'自転車に乗る', skip:'スキップ',
    thoughtWho:'あなた — 心の声',
    thought:'「たしか、番号は1207だったはず……」',
    thoughtNote:'鍵は朝から冷たい空気の中に置きっぱなし。ダイヤルは固いかもしれません。',
    enterCode:'番号を入力する', notYet:'まだいい',
    lockTitle:'番号錠', lockSub:'4桁です。ダイヤルが小さく鳴ります。',
    lockHint:'4桁の番号を入力してください。',
    wrong:'違いました。鍵は動きません。もう一度どうぞ。',
    correct:'カチッ。それです。',
    cancel:'離れる', unlockButton:'開ける', clear:'クリア',
    completeTitle:'タスク完了 — 自転車に乗りました',
    complete:'配達ボックスは空、ライトは点灯。高円寺は夕日に金色です。次の配達は準備ができてから。ドラッグで見回せます。',
    dismount:'降りる', restart:'最初から',
  },
}

// Cable combination lock, looped from the seat stays to the stand behind
// the bicycle. The whole loop travels when the rider takes it off.
function cableLock() {
  const g=new T.Group()
  const cable=paint(0x24282c,.55,.35)
  const points=[
    V(-.4,.72,-.02),V(-.52,.6,-.2),V(-.5,.42,-.36),V(-.32,.34,-.42),
    V(-.14,.42,-.38),V(-.16,.62,-.2),V(-.28,.74,-.04),V(-.4,.72,-.02),
  ]
  g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points,true),48,.013,7),cable))
  const points2=points.map(p=>p.clone().add(V(.018,-.025,.012)))
  g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points2,true),48,.01,7),cable))
  // Lock body with four dials, hanging where the cable ends meet.
  const body=group(g,-.4,.68,-.08)
  body.rotation.set(.2,.4,.15)
  slab(body,paint(0x2c3236,.38,.6),0,0,0,.16,.065,.055,.018)
  box(body,paint(0xf06415,.4,.2),0,.038,0,.16,.014,.056)
  for(let i=0;i<4;i++) {
    rod(body,paint(0xc7cbc6,.3,.75),-.054+i*.036,-.01,-.032,-.054+i*.036,-.01,.032,.021,14)
    box(body,paint(0x14171a,.5,.3),-.054+i*.036,.012,.03,.02,.018,.006)
  }
  collapse(g)
  return g
}

type Key={
  t:number, pose:Pose, lean:number, steer:number, stand:number,
  chain:T.Vector3, chainTurn:number, camera:T.Vector3, look:T.Vector3,
}
const pose=(hips:T.Vector3,yaw:number,lean:number,handNear:T.Vector3,handFar:T.Vector3,
            footNear:T.Vector3,footFar:T.Vector3,headYaw=0,headPitch=0):Pose=>
  ({hips,yaw,lean,handNear,handFar,footNear,footFar,headYaw,headPitch})

const gripNear=V(.245,1.095,.275), gripFar=V(.245,1.095,-.275)
const pedalNear=V(.06,.245,.13), pedalFar=V(-.18,.485,-.13)
// One continuous piece of staging: lock off, chain onto the rack, both
// hands on the bicycle, stand up, step through the low frame, settle.
// Feet gain a lift between keys in the sampler, so they never skate.
const keys:Key[]=[
  {t:0,lean:.115,steer:.4,stand:0,chain:V(0,0,0),chainTurn:0,
    camera:V(2.4,1.75,3.1),look:V(-.15,.72,0),
    pose:pose(V(-.36,.87,.62),1.32,.3,V(-.14,.64,.4),V(-.42,.6,.06),V(-.14,.07,.7),V(-.6,.07,.56),0,.28)},
  {t:.85,lean:.115,steer:.4,stand:0,chain:V(-.02,.18,.14),chainTurn:.3,
    camera:V(1.7,1.6,3.25),look:V(-.15,.75,0),
    pose:pose(V(-.34,.93,.64),1.15,.1,V(-.1,.74,.52),V(-.46,.82,.36),V(-.14,.07,.7),V(-.6,.07,.56),0,.14)},
  {t:1.65,lean:.11,steer:.34,stand:0,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(.7,1.5,3.45),look:V(0,.78,0),
    pose:pose(V(-.08,.93,.68),.72,.12,V(.12,.82,.5),V(-.42,.88,.24),V(.14,.07,.74),V(-.34,.07,.6),.1,.08)},
  {t:2.45,lean:.05,steer:.14,stand:.55,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(.25,1.42,3.55),look:V(0,.8,0),
    pose:pose(V(.0,.93,.54),.28,.14,gripNear.clone(),V(-.31,1.0,.1),V(-.36,.2,.3),V(-.02,.07,.62),0,.1)},
  {t:3.05,lean:0,steer:.04,stand:1,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(.35,1.4,3.5),look:V(0,.82,0),
    pose:pose(V(-.02,.94,.42),.06,.17,gripNear.clone(),gripFar.clone(),V(-.04,.07,.42),V(.02,.48,.02),0,.12)},
  {t:3.65,lean:0,steer:0,stand:1,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(.8,1.42,3.4),look:V(0,.84,0),
    pose:pose(V(-.12,.96,.14),0,.19,gripNear.clone(),gripFar.clone(),V(-.04,.07,.4),V(-.08,.07,-.3),0,.08)},
  {t:4.35,lean:0,steer:0,stand:1,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(1.5,1.48,3.2),look:V(-.02,.86,0),
    pose:pose(V(-.3,1.02,0),0,.22,gripNear.clone(),gripFar.clone(),V(-.02,.07,.32),pedalFar.clone(),0,.05)},
  {t:5.15,lean:0,steer:-.05,stand:1,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(2.3,1.55,2.85),look:V(0,.88,0),
    pose:pose(V(-.3,1.035,0),0,.27,gripNear.clone(),gripFar.clone(),pedalNear.clone(),pedalFar.clone(),-.28,.02)},
  {t:6.0,lean:0,steer:0,stand:1,chain:V(.02,-.04,-.15),chainTurn:.15,
    camera:V(2.75,1.62,2.45),look:V(0,.9,0),
    pose:pose(V(-.3,1.02,0),0,.24,gripNear.clone(),gripFar.clone(),pedalNear.clone(),pedalFar.clone(),.08,-.04)},
]
const DURATION=6.0

function sample(time:number) {
  const t=T.MathUtils.clamp(time,0,DURATION)
  let i=0
  while(i<keys.length-2 && t>keys[i+1].t)i++
  const a=keys[i], b=keys[i+1]
  const raw=T.MathUtils.clamp((t-a.t)/Math.max(.0001,b.t-a.t),0,1)
  const u=raw*raw*(3-2*raw)
  const mix=(x:T.Vector3,y:T.Vector3,lift=0)=>{
    const v=x.clone().lerp(y,u)
    if(lift)v.y+=Math.sin(raw*Math.PI)*Math.min(lift,x.distanceTo(y)*.38)
    return v
  }
  const number=(x:number,y:number)=>T.MathUtils.lerp(x,y,u)
  return {
    lean:number(a.lean,b.lean), steer:number(a.steer,b.steer), stand:number(a.stand,b.stand),
    chain:mix(a.chain,b.chain), chainTurn:number(a.chainTurn,b.chainTurn),
    camera:a.camera.clone().lerp(b.camera,raw), look:a.look.clone().lerp(b.look,raw),
    pose:{
      hips:mix(a.pose.hips,b.pose.hips), yaw:number(a.pose.yaw,b.pose.yaw),
      lean:number(a.pose.lean,b.pose.lean), headYaw:number(a.pose.headYaw,b.pose.headYaw),
      headPitch:number(a.pose.headPitch,b.pose.headPitch),
      handNear:mix(a.pose.handNear,b.pose.handNear), handFar:mix(a.pose.handFar,b.pose.handFar),
      footNear:mix(a.pose.footNear,b.pose.footNear,.15),
      footFar:mix(a.pose.footFar,b.pose.footFar,.15),
    } satisfies Pose,
  }
}

type State='seek'|'thought'|'code'|'mounting'|'mounted'|'unlocked'

export function createDelivery(camera:T.PerspectiveCamera) {
  const stage=new T.Group()
  stage.position.set(bicycleStand.x,streetLevel+.025,bicycleStand.z)
  // A soft contact shadow under the bicycle and rider. The station shadow
  // map is baked once at startup, so moving parts need their own grounding.
  const shadowCanvas=document.createElement('canvas')
  shadowCanvas.width=shadowCanvas.height=128
  const sc=shadowCanvas.getContext('2d')!
  const gradient=sc.createRadialGradient(64,64,4,64,64,62)
  gradient.addColorStop(0,'rgba(10,10,12,.5)')
  gradient.addColorStop(.65,'rgba(10,10,12,.28)')
  gradient.addColorStop(1,'rgba(10,10,12,0)')
  sc.fillStyle=gradient; sc.fillRect(0,0,128,128)
  const blob=new T.Mesh(new T.PlaneGeometry(2.3,1.15),
    new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}))
  blob.rotation.x=-Math.PI/2; blob.position.y=.012; blob.renderOrder=1
  stage.add(blob)
  const bike=buildBicycle({delivery:true,moving:true,color:0x176b6b})
  stage.add(bike.group)
  const chain=cableLock(); stage.add(chain)
  const rider=createRider(); rider.group.visible=false; stage.add(rider.group)
  stage.traverse(o=>{if(o instanceof T.Mesh && o!==blob){o.castShadow=true;o.receiveShadow=true}})

  const $=(id:string)=>document.getElementById(id)!
  const objective=$('objective'), interact=$('interact') as HTMLButtonElement
  const dialog=$('delivery'), thoughtCard=$('thoughtCard'), lockCard=$('lockCard')
  const complete=$('complete'), fade=$('sceneFade')
  const message=$('lockMessage'), submit=$('lockSubmit') as HTMLButtonElement
  const slots=Array.from({length:4},()=>{
    const slot=document.createElement('span')
    slot.className='code-slot'
    $('codeDisplay').append(slot)
    return slot
  })
  let text=messages.en
  let state:State='seek'
  let digits='', busy=false, shownObjective='', promptShown=false
  let mountTime=0, mountFrom=0, orbitYaw=.73, orbitPitch=.19
  let walk:ReturnType<typeof walker>|undefined
  let canvas:HTMLCanvasElement|undefined
  let audio:AudioContext|undefined

  function park(locked=true) {
    bike.group.rotation.set(.115,0,0)
    bike.steer.rotation.y=.4
    bike.stand.rotation.z=0
    bike.cranks.rotation.z=0
    chain.visible=true
    chain.position.copy(locked?V(0,0,0):V(.02,-.04,-.15))
    chain.rotation.set(0,locked?0:.15,0)
    rider.group.visible=false
  }
  park()

  function tone(freq:number,duration=.09,kind:OscillatorType='sine',gain=.07,delay=0) {
    if($('btnMute').getAttribute('aria-pressed')==='true')return
    audio??=new AudioContext()
    if(audio.state==='suspended')void audio.resume()
    const at=audio.currentTime+delay
    const osc=audio.createOscillator(), amp=audio.createGain()
    osc.type=kind; osc.frequency.value=freq
    amp.gain.setValueAtTime(gain,at)
    amp.gain.exponentialRampToValueAtTime(.0001,at+duration)
    osc.connect(amp).connect(audio.destination)
    osc.start(at); osc.stop(at+duration+.02)
  }
  const click=()=>tone(1650,.05,'square',.022)

  function setObjective(key:string,kicker:string,title:string,hint:string,done=false) {
    if(shownObjective===key+title)return
    shownObjective=key+title
    $('objectiveKicker').textContent=kicker
    $('objectiveTitle').textContent=title
    $('objectiveHint').textContent=hint
    objective.classList.toggle('done',done)
  }
  function refreshObjective() {
    if(!walk)return
    if(state==='mounted'){setObjective('done',text.doneKicker,text.doneTitle,text.done,true);return}
    if(transit.age.value>.5){
      setObjective('future',text.kicker,text.futureTitle,text.future);return
    }
    const area=walk.area(), {x,y:z}=walk.pos
    const hint=area==='platform'?text.platform:area==='stairs'?text.stairs
      :x<4.3?text.hall:x<8.6?text.gates
      :Math.hypot(x-bicycleStand.x,z-bicycleStand.z)<3.2?text.near:text.outside
    setObjective(area+hint,text.kicker,text.title,hint)
  }

  function showPrompt(label:string|undefined) {
    promptShown=!!label
    interact.classList.toggle('show',promptShown)
    if(label)$('interactText').textContent=label
  }
  function nearBicycle() {
    return !!walk && walk.area()==='lower' && walk.pos.x>8.4 && transit.age.value<.5 &&
      Math.hypot(walk.pos.x-bicycleStand.x,walk.pos.y-bicycleStand.z)<1.9
  }

  function drawCode(kind:'idle'|'bad'|'good'='idle') {
    slots.forEach((slot,i)=>{
      slot.textContent=digits[i]??'·'
      slot.className='code-slot'+(kind!=='idle'?' '+kind:i===digits.length?' next':'')
    })
    submit.disabled=digits.length!==4 || busy
  }
  function say(words:string,kind:''|'bad'|'good'='') {
    message.textContent=words
    message.className=kind
  }
  function openDialog(card:HTMLElement) {
    dialog.classList.add('open')
    document.body.classList.add('delivery-open')
    thoughtCard.hidden=card!==thoughtCard
    lockCard.hidden=card!==lockCard
    showPrompt(undefined)
    walk?.freeze(true)
    if(document.pointerLockElement)document.exitPointerLock()
    card.querySelector<HTMLButtonElement>('.delivery-primary, #lockSubmit')?.focus({preventScroll:true})
  }
  function closeDialog(relock=false) {
    dialog.classList.remove('open')
    document.body.classList.remove('delivery-open')
    thoughtCard.hidden=lockCard.hidden=true
    walk?.freeze(false)
    if(relock && canvas && matchMedia('(pointer:fine)').matches) {
      try{void canvas.requestPointerLock?.()?.catch(()=>{})}catch{/* click to look again */}
    }
  }
  function interactNow() {
    if(state==='mounting'){mountTime=DURATION;fade.classList.remove('on');return}
    if(!nearBicycle())return
    walk?.begin()
    if(state==='unlocked'){startMounting(1.65);return}
    if(state!=='seek')return
    state='thought'
    click()
    openDialog(thoughtCard)
  }
  function showCode() {
    state='code'
    digits=''; busy=false
    say(text.lockHint)
    drawCode()
    openDialog(lockCard)
  }
  function cancel() {
    if(state!=='thought' && state!=='code')return
    state='seek'
    click()
    closeDialog(true)
  }
  function type(key:string) {
    if(state!=='code' || busy)return
    if(key==='back')digits=digits.slice(0,-1)
    else if(key==='clear')digits=''
    else if(digits.length<4)digits+=key
    else return
    click()
    say(text.lockHint)
    drawCode()
  }
  function tryCode() {
    if(state!=='code' || busy || digits.length!==4)return
    busy=true
    if(digits!==CODE) {
      // Rejected, plainly: the lock shakes, the dials clear, and the
      // player can try again as many times as they need.
      tone(150,.16,'triangle',.09); tone(112,.2,'triangle',.08,.06)
      say(text.wrong,'bad')
      drawCode('bad')
      lockCard.classList.remove('shake')
      void lockCard.offsetWidth
      lockCard.classList.add('shake')
      setTimeout(()=>{digits='';busy=false;drawCode()},680)
      return
    }
    tone(2100,.06,'square',.05)
    tone(880,.22,'sine',.07,.07)
    tone(1318,.3,'sine',.06,.15)
    say(text.correct,'good')
    drawCode('good')
    setTimeout(()=>{busy=false;startMounting(0)},820)
  }

  function applyFrame(time:number) {
    const frame=sample(time)
    rider.setPose(frame.pose)
    bike.group.rotation.x=frame.lean
    bike.steer.rotation.y=frame.steer
    bike.stand.rotation.z=-1.18*frame.stand
    chain.position.copy(frame.chain)
    chain.rotation.y=frame.chainTurn
    camera.position.copy(stage.position).add(frame.camera)
    camera.lookAt(stage.position.clone().add(frame.look))
  }
  function startMounting(from:number) {
    state='mounting'
    mountFrom=from
    mountTime=-.45
    dialog.classList.remove('open')
    thoughtCard.hidden=lockCard.hidden=true
    document.body.classList.add('delivery-open')
    complete.classList.remove('show')
    walk?.freeze(true)
    if(document.pointerLockElement)document.exitPointerLock()
    fade.classList.add('on')
    showPrompt(undefined)
  }
  function finishMounting() {
    state='mounted'
    applyFrame(DURATION)
    fade.classList.remove('on')
    showPrompt(undefined)
    complete.classList.add('show')
    orbitYaw=.73; orbitPitch=.19
    refreshObjective()
  }
  function dismount() {
    if(state!=='mounted')return
    fade.classList.add('on')
    complete.classList.remove('show')
    setTimeout(()=>{
      park(false)
      state='unlocked'
      document.body.classList.remove('delivery-open')
      walk?.place(bicycleStand.x,bicycleStand.z+1.15,'lower',0,-.08)
      walk?.freeze(false)
      fade.classList.remove('on')
    },420)
  }
  function reset() {
    state='seek'; digits=''; busy=false; shownObjective=''
    park()
    dialog.classList.remove('open')
    thoughtCard.hidden=lockCard.hidden=true
    complete.classList.remove('show')
    fade.classList.remove('on')
    document.body.classList.remove('delivery-open')
    walk?.freeze(false)
    showPrompt(undefined)
    refreshObjective()
  }

  // Keypad first, because a phone has no number row and a pointer-locked
  // desktop still deserves buttons it can click.
  const pad=$('keypad')
  for(const key of ['1','2','3','4','5','6','7','8','9','clear','0','back']) {
    const button=document.createElement('button')
    button.type='button'
    button.dataset.key=key
    if(key==='clear' || key==='back')button.className='utility'
    button.textContent=key==='back'?'⌫':key
    button.addEventListener('click',()=>type(key))
    pad.append(button)
  }
  function localize() {
    text=document.documentElement.lang==='ja'?messages.ja:messages.en
    $('thoughtWho').textContent=text.thoughtWho
    $('thoughtText').textContent=text.thought
    $('thoughtNote').textContent=text.thoughtNote
    $('thoughtContinue').textContent=text.enterCode
    $('thoughtCancel').textContent=text.notYet
    $('lockTitle').textContent=text.lockTitle
    $('lockSub').textContent=text.lockSub
    $('lockCancel').textContent=text.cancel
    submit.textContent=text.unlockButton
    $('completeTitle').textContent=text.completeTitle
    $('completeText').textContent=text.complete
    $('completeDismount').textContent=text.dismount
    $('completeRestart').textContent=text.restart
    const clear=pad.querySelector<HTMLButtonElement>('[data-key=clear]')
    if(clear)clear.textContent=text.clear
    shownObjective=''
    refreshObjective()
    if(state==='code')say(text.lockHint)
  }
  localize()
  window.addEventListener('languagechange',localize)

  interact.addEventListener('click',interactNow)
  $('thoughtContinue').addEventListener('click',()=>{click();showCode()})
  $('thoughtCancel').addEventListener('click',cancel)
  $('lockCancel').addEventListener('click',cancel)
  submit.addEventListener('click',tryCode)
  $('completeDismount').addEventListener('click',dismount)
  $('completeRestart').addEventListener('click',()=>walk?.restart())
  window.addEventListener('keydown',e=>{
    if(e.metaKey || e.ctrlKey || e.altKey || !document.body.classList.contains('ready'))return
    if(state==='code') {
      const digit=/^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1]
      if(digit!==undefined){e.preventDefault();type(digit)}
      else if(e.code==='Backspace'){e.preventDefault();type('back')}
      else if(e.code==='Enter' || e.code==='NumpadEnter'){e.preventDefault();tryCode()}
      else if(e.code==='Escape')cancel()
      return
    }
    if(state==='thought') {
      if(e.code==='Enter' || e.code==='KeyE' || e.code==='Space'){e.preventDefault();click();showCode()}
      else if(e.code==='Escape')cancel()
      return
    }
    if(state==='mounting' && (e.code==='KeyE' || e.code==='Escape' || e.code==='Enter')) {
      mountTime=DURATION; fade.classList.remove('on'); return
    }
    if(state==='mounted' && e.code==='KeyE'){dismount();return}
    if(e.code==='KeyE' && promptShown)interactNow()
  })

  return {
    group:stage,
    bind(walkerApi:ReturnType<typeof walker>,target:HTMLCanvasElement) {
      walk=walkerApi; canvas=target
      walk.bindRestart(reset)
      // Drag to look around the finished scene, touch or mouse alike.
      let dragging=false,lastX=0,lastY=0
      target.addEventListener('pointerdown',e=>{
        if(state!=='mounted')return
        dragging=true; lastX=e.clientX; lastY=e.clientY
      })
      window.addEventListener('pointermove',e=>{
        if(!dragging || state!=='mounted')return
        orbitYaw=T.MathUtils.clamp(orbitYaw-(e.clientX-lastX)*.006,-.7,2.05)
        orbitPitch=T.MathUtils.clamp(orbitPitch+(e.clientY-lastY)*.004,.02,.68)
        lastX=e.clientX; lastY=e.clientY
      })
      window.addEventListener('pointerup',()=>dragging=false)
      refreshObjective()
    },
    update(dt:number) {
      if(state==='mounting') {
        mountTime+=dt
        if(mountTime>=0) {
          if(!rider.group.visible){
            rider.group.visible=true
            fade.classList.remove('on')
            showPrompt(text.skip)
          }
          applyFrame(Math.min(DURATION,Math.max(mountFrom,mountFrom+mountTime)))
          if(mountFrom+mountTime>=DURATION)finishMounting()
        }
        return
      }
      if(state==='mounted') {
        const look=stage.position.clone().add(V(0,.9,0))
        const radius=3.75
        camera.position.set(
          look.x+Math.cos(orbitYaw)*Math.cos(orbitPitch)*radius,
          look.y+Math.sin(orbitPitch)*radius,
          look.z+Math.sin(orbitYaw)*Math.cos(orbitPitch)*radius)
        camera.lookAt(look)
        return
      }
      refreshObjective()
      showPrompt((state==='seek' || state==='unlocked') && nearBicycle()
        ? state==='seek'?text.unlock:text.getOn : undefined)
    },
  }
}
