import * as T from 'three'
import { random } from './parts'
import { yieldPage } from './startup'

// Periodic wave slopes. Trace a regular sheet of rays through those slopes
// onto a receiver below, concentrating light where refracted rays converge.
// RG stores direction, B stores the resulting caustic intensity.
export async function waveTexture(){
  const n=384
  const rng=random(51512)
  const dx=new Float32Array(n*n),dz=new Float32Array(n*n)
  const light=new Float32Array(n*n)
  const data=new Uint8Array(n*n*4)
  const ix=(x:number,y:number)=>((x+n)%n)+((y+n)%n)*n
  for(let i=0;i<26;i++){
    if(i%4===0)await yieldPage()
    const a=rng()*6.283,frequency=2+rng()**1.55*21
    const kx=Math.round(Math.cos(a)*frequency),ky=Math.round(Math.sin(a)*frequency)
    const phi=rng()*6.283,weight=.33/(1+frequency*.025)
    for(let z=0;z<n;z++){
      for(let x=0;x<n;x++){
        const w=weight*Math.sin((kx*x+ky*z)*2*Math.PI/n+phi)
        dx[z*n+x]+=w*kx/frequency
        dz[z*n+x]+=w*ky/frequency
      }
    }
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=z*n+x
    const u=x-dx[i]*6.4,v=z-dz[i]*6.4
    const a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b
    light[ix(a,b)]+=(1-s)*(1-t)
    light[ix(a+1,b)]+=s*(1-t)
    light[ix(a,b+1)]+=(1-s)*t
    light[ix(a+1,b+1)]+=s*t
    data[i*4]=T.MathUtils.clamp(128+dx[i]*66,0,255)
    data[i*4+1]=T.MathUtils.clamp(128+dz[i]*66,0,255)
    data[i*4+3]=255
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=z*n+x
    const sum=light[i]*4+light[ix(x-1,z)]+light[ix(x+1,z)]+light[ix(x,z+1)]+light[ix(x,z-1)]
    data[i*4+2]=Math.min(255,sum*5.6)
  }
  const tex=new T.DataTexture(data,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}
