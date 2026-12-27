import {activeProfile,cameraProfiles} from '../lib/local-profiles.js'

const identity=[1,0,0,0,1,0,0,0,1]
const limit=(value,min,max)=>Math.max(min,Math.min(max,value))

// Calibration only changes with the source, profile and white point. The
// exposure/meter path can reuse the matrix without rebuilding the 3D LUT.
export function cameraSolver(wasm,allocate) {
  const input=allocate(80*8),out=allocate(15*8)
  const cache=new WeakMap()

  function solve(scene,settings={},sample) {
    if(scene?.whiteBalanceSource!=='camera')return null
    const key=settings.cameraProfile||''
    const k=sample?0:settings.kelvin||0
    const tint=k?settings.wbTint||0:0
    const entry=cache.get(scene)
    // Re-importing a matrix-only library entry can make its map available
    // under the same content hash. Include object identity in the cache.
    const source=key==='embedded'?scene.embeddedProfile:cameraProfiles.get(key)
    if(!sample&&entry?.id===key&&entry.source===source&&entry.k===k&&entry.tint===tint)return entry.plan
    const profile=activeProfile(scene,settings)
    if(key&&!profile)throw Error('The selected camera profile is unavailable for this photo.')
    const pair=profile?.colorMatrices
    if(!pair&&!scene.xyzToCamera)return null
    const gains=scene.whiteBalance.map(g=>1/g)
    const s=new Float64Array(wasm.memory.buffer,input,80)
    const mode=profile?profile.forwardMatrices?2:1:0
    s.set([k?limit(k,2000,25000):0,limit(tint,-150,150),...profile?.temperatures??[0,0],mode,scene.headroom])
    s.set(gains,6)
    s.set(sample??gains,9)
    for(const i of [0,1]){
      s.set(pair?.[i]??scene.xyzToCamera,12+9*i)
      s.set(profile?.calibrationMatrices?.[i]??identity,30+9*i)
      if(mode===2)s.set(profile.forwardMatrices[i],51+9*i)
    }
    s.set(profile?.analogBalance??[1,1,1],48)
    s.set(scene.cameraMatrix,69)
    s.set(profile?.calibrationTemperatures??profile?.temperatures??[0,0],78)
    if(!wasm.camera_plan(input,s.length,out,15))return null
    const result=new Float64Array(wasm.memory.buffer,out,15)
    if(!result.every(Number.isFinite))return null
    const [kelvin,wbTint,weight]=result
    const matrix=Array.from(result.subarray(3,12))
    if(matrix.some(x=>Math.abs(x)>4096))return null
    const limited=!!k&&(Math.abs(kelvin-k)>.001||Math.abs(wbTint-tint)>.0001)
    const plan={kelvin,wbTint,weight,limited,matrix,neutral:Array.from(result.subarray(12))}
    if(profile?.hueSatMap)plan.map={...profile.hueSatMap,weight}
    if(profile?.lookTable)plan.lookTable=profile.lookTable
    if(profile?.toneCurve)plan.toneCurve=profile.toneCurve
    if(profile?.exposureOffset!=null)plan.exposureOffset=profile.exposureOffset
    if(!sample)cache.set(scene,{id:key,k,tint,plan,source})
    return plan
  }

  function transform(scene,settings) {
    if(!scene||(!settings.cameraProfile&&!settings.kelvin))return null
    const plan=solve(scene,settings)
    if(!plan&&settings.cameraProfile)throw Error('This camera profile cannot render the selected white balance.')
    return plan
  }
  return {solve,transform}
}
