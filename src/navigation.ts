import type { Vector2 } from 'three'
import { obstacles } from './parts'

// The walkable station is three surfaces that overlap in plan view: the
// island platform, the exit stair shaft below it, and street level. Keeping
// the surface the player is standing on, rather than deriving height from
// x/z alone, is what lets the concourse run underneath the platform.
export type Area = 'platform' | 'stairs' | 'lower'

// Platform paving is y=0 throughout the model. The street, and therefore
// the concourse floor, is the -7.5 datum used by the city.
export const streetLevel = -7.5
export const landingLevel = -3.768
export const stairTop = -12
export const flightOneEnd = -19.296
export const flightTwoStart = -20.7
export const stairBottom = -27.996

// Street-level layout shared by the geometry in concourse.ts and the
// collision below, so a gate body cannot drift away from the thing that
// stops the player.
export const hall = { west:-3.4, east:8.5, north:-28, south:-34.6 }
export const exitOpening = { north:-28.95, south:-33.25 }
export const gateX = 5.15
export const gateBodies = [-33.9,-32.2,-30.5,-28.8]
export const forecourt = { west:8.5, east:13.65, north:-24, south:-38 }
export const bicycleStand = { x:11, z:-34.9 }

type Rect = [number,number,number,number]
type Blocker = {x:number,z:number,w:number,d:number}
const blocker = (x:number,z:number,width:number,depth:number):Blocker =>
  ({x,z,w:width/2,d:depth/2})

// Rectangles bound the player's centre, so they are already inset by
// roughly a shoulder radius from the walls they describe.
const surfaces: Record<Area,Rect[]> = {
  platform: [[-3.433,-53.34,3.433,53.34]],
  stairs: [[-.74,-28.4,.74,-11.6]],
  lower: [
    [-.74,-28.4,.74,-27.9],
    [hall.west+.25,hall.south+.25,hall.east-.25,hall.north-.25],
    [hall.east-.25,exitOpening.south+.25,forecourt.west+.25,exitOpening.north-.25],
    [forecourt.west+.25,forecourt.south+.3,forecourt.east-.3,forecourt.north-.3],
  ],
}

// Ticket gates and their glass returns, columns, machines and kiosk in the
// hall; racks, parked bicycles, planters and the station sign outside.
export const lowerBlockers: Blocker[] = [
  ...gateBodies.map(z=>blocker(gateX,z,1.72,.3)),
  blocker(gateX,-34.42,.1,.42), blocker(gateX,-28.32,.1,.68),
  blocker(1.6,-33.7,.62,.62), blocker(1.6,-28.9,.62,.62),
  blocker(7.1,-28.35,1.9,.55),            // ticket machines
  blocker(-3.05,-31.3,.8,3.4),            // kiosk counter
  blocker(-1.2,-34.25,1.5,.6),            // vending and bins
  blocker(3.4,-34.3,1.7,.5),              // bench
  blocker(bicycleStand.x,bicycleStand.z,1.75,.34),
  blocker(11,-36.55,1.85,2.3), blocker(10.15,-33.9,.2,.2), blocker(10.15,-28.3,.2,.2),
  blocker(10.2,-26.2,2.2,.85), blocker(12.7,-26.2,1.5,.85),
  blocker(12.9,-30.4,.42,.42),            // forecourt lamp and sign post
  blocker(9.05,-24.7,.95,.95), blocker(12.45,-28.6,.8,.35),
  blocker(12.55,-27.6,.55,1.7), blocker(12.55,-25.2,.55,1.7),
]

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))

// Project onto the closest rectangle. With the short steps a frame produces
// this slides the player along a wall instead of sticking to it, and it
// behaves sensibly at the concave corners where the exit meets the hall.
function contain(p:Vector2, rects:Rect[]) {
  let best=Infinity, bx=p.x, bz=p.y
  for(const [x1,z1,x2,z2] of rects) {
    const x=clamp(p.x,x1,x2), z=clamp(p.y,z1,z2)
    const d=(x-p.x)**2+(z-p.y)**2
    if(d<best){best=d;bx=x;bz=z}
    if(!best)break
  }
  p.set(bx,bz)
}

function push(p:Vector2, list:Blocker[]) {
  const r=.248
  for(const {x,z,w,d} of list) {
    const dx=p.x-clamp(p.x,x-w,x+w)
    const dz=p.y-clamp(p.y,z-d,z+d)
    const dist=dx*dx+dz*dz
    if(dist>=r*r || dist===0) continue
    const scale=r/Math.sqrt(dist)-1
    p.x+=dx*scale
    p.y+=dz*scale
  }
}

// Constrain one step and report the surface the player is now on. The
// thresholds sit a little past each doorway and differ by direction, so
// standing on the top or bottom step cannot flicker between surfaces.
export function constrainPlayer(p:Vector2, area:Area):Area {
  contain(p,surfaces[area])
  if(area==='platform')push(p,obstacles)
  if(area==='lower')push(p,lowerBlockers)
  contain(p,surfaces[area])
  const inShaft=Math.abs(p.x)<.78
  // Only the mouth of the shaft counts. The platform also runs past the
  // far railing, and standing there must not drop the player through it.
  if(area==='platform' && inShaft && p.y<=-12.08 && p.y>-13.2) return 'stairs'
  if(area==='stairs' && p.y>=-11.82) return 'platform'
  if(area==='stairs' && p.y<=-28.28) return 'lower'
  if(area==='lower' && inShaft && p.y>=-28.02) return 'stairs'
  return area
}

// A smooth ramp per flight rather than the literal treads: the eye should
// descend the way a head does, not step down 15 cm at a time.
export function floorHeight(area:Area, z:number) {
  if(area==='platform') return 0
  if(area==='lower') return streetLevel
  if(z>=stairTop) return 0
  if(z>=flightOneEnd) return landingLevel*(stairTop-z)/(stairTop-flightOneEnd)
  if(z>=flightTwoStart) return landingLevel
  if(z>=stairBottom)
    return landingLevel+(streetLevel-landingLevel)*(flightTwoStart-z)/(flightTwoStart-stairBottom)
  return streetLevel
}
