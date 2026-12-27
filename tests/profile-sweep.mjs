// Local numerical stress test. Supply a folder of profiles to check. Only
// counts leave the process, never matrices, names or other profile data.
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {createEngine} from '../engine/index.js'
import {parseCameraProfile} from '../lib/camera-profile.js'

const root=process.argv[2]
if(!root)throw Error('Run node tests/profile-sweep.mjs /path/to/camera-profiles')
const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const counts={profiles:0,unsupported:0,oneMap:0,twoMaps:0,mapWarnings:0,combinations:0,limited:0,failed:0}
const rendering={looks:0,srgbLooks:0,curves:0,earlyWhite:0,offsets:0,warnings:0,samples:0,knots:0,maxKnotError:0}
const patches=[[0,0,0],[.18,.18,.18],[.1,.04,.01],[.12,.07,.32],[.2,.5,.08],[.9,.05,.06],[1.7,.6,.4]]

function checkRendering(scene,profile) {
  const {lookTable,toneCurve,exposureOffset}=profile
  if(lookTable)rendering.looks++
  if(lookTable?.encoding===1)rendering.srgbLooks++
  if(toneCurve)rendering.curves++
  if(toneCurve?.at(-2)<1)rendering.earlyWhite++
  if(exposureOffset!=null)rendering.offsets++
  if(profile.lookWarning)rendering.warnings++
  const s={cameraProfile:'embedded',hueSatMap:true,profileLook:true,profileTone:true,profileExposure:true}
  const plan=engine.scenePlan(s,scene)
  if(toneCurve){
    const table=plan.profile.curve
    if(!table.every(v=>v>=0&&v<=1))counts.failed++
    for(let i=0;i<toneCurve.length;i+=2) {
      const x=Math.sqrt(toneCurve[i])*(table.length-1)
      const j=Math.min(Math.floor(x),table.length-2)
      const estimate=table[j]+(table[j+1]-table[j])*(x-j)
      rendering.knots++
      rendering.maxKnotError=Math.max(rendering.maxKnotError,Math.abs(estimate-toneCurve[i+1]))
    }
  }
  for(const patch of patches){
    const sample=engine.sceneSample(patch,s,scene)
    const result=engine.profileSample(sample,s,scene)
    if(!result.every(Number.isFinite))counts.failed++
    rendering.samples++
  }
}
for(const entry of await readdir(root,{recursive:true,withFileTypes:true})){
  if(!entry.isFile()||!entry.name.toLowerCase().endsWith('.dcp'))continue
  const bytes=await readFile(join(entry.parentPath,entry.name))
  let profile
  try {profile=parseCameraProfile(bytes)}
  catch {counts.unsupported++;continue}
  counts.profiles++
  if(profile.hueSatMap?.tables.length===1)counts.oneMap++
  if(profile.hueSatMap?.tables.length===2)counts.twoMaps++
  if(profile.hueSatWarning)counts.mapWarnings++
  // Synthetic gains isolate transform stability from actual camera metering.
  const scene={model:profile.model,embeddedProfile:profile,whiteBalanceSource:'camera',
    whiteBalance:[2,1,1.7],headroom:2,cameraMatrix:[1,0,0,0,1,0,0,0,1]}
  checkRendering(scene,profile)
  for(const kelvin of [2000,2500,2856,3000,4000,5500,6504,8000,12000,25000]){
    for(const wbTint of [-150,-75,0,75,150]){
      const plan=engine.cameraPlan(scene,{kelvin,wbTint,cameraProfile:'embedded'})
      counts.combinations++
      if(!plan?.matrix.every(Number.isFinite))counts.failed++
      if(plan?.limited)counts.limited++
    }
  }
}
console.log(counts,rendering)
if(!counts.profiles||counts.failed)process.exitCode=1
