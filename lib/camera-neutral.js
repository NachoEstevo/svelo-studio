import {frameToSensor} from './optics.js'
import {geometry} from '../render/geometry.js'

// Pick a 5 × 5 patch from the native camera planes. The display transform,
// highlights, profile, exposure and any style must not contaminate the sample.
export function cameraNeutral(image,settings,x,y) {
  const {raw16,scene,naturalWidth:w,naturalHeight:h}=image
  if(!scene?.clipLevels||scene.whiteBalanceSource!=='camera')return null
  const [u,v]=frameToSensor(geometry(w,h,settings),x,y)
  const cx=Math.floor(u*w),cy=Math.floor(v*h)
  const result=[0,0,0]
  let count=0
  for(let j=Math.max(cy-2,0);j<=Math.min(cy+2,h-1);j++){
    for(let i=Math.max(cx-2,0);i<=Math.min(cx+2,w-1);i++){
      const offset=4*(j*w+i)
      for(let c=0;c<3;c++){
        const value=raw16[offset+c]/(65535*scene.clipLevels[c])
        if(value<.002||value>.98)return null
        result[c]+=value
      }
      count++
    }
  }
  return count>=9?result.map(value=>value/count):null
}

export function pickedBalance(engine,image,settings,x,y) {
  const sample=cameraNeutral(image,settings,x,y)
  if(!sample)return null
  const plan=engine.cameraPlan(image.scene,settings,sample)
  if(!plan||Math.abs(plan.wbTint)>150||plan.kelvin<2000.01||plan.kelvin>24999.9)return null
  const wb={kelvin:Math.round(plan.kelvin),wbTint:Math.round(plan.wbTint*10)/10,temperature:0,tint:0}
  const check=engine.cameraPlan(image.scene,{...settings,...wb})
  if(!check||check.neutral.some((n,i)=>Math.abs(n*sample[1]/sample[i]-1)>.01))return null
  return wb
}
