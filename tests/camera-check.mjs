// Called by camera-check.py with verified local files. Only patch statistics
// cross the process boundary. Original camera samples and DCPs stay local.
import {readFileSync} from 'node:fs'
import {createEngine} from '../engine/index.js'
import {developRaw} from '../lib/raw-decode.js'
import {parseCameraProfile} from '../lib/camera-profile.js'
import {cameraProfiles} from '../lib/local-profiles.js'

const {jobs,radius,yWeights,mix}=JSON.parse(readFileSync(0,'utf8'))
const engine=await createEngine(readFileSync(new URL('../engine/color.wasm',import.meta.url)))
const gray=21 // D04, the only patch used for white balance and exposure.
const n=(radius*2+1)**2
const scale=(rgb,k)=>rgb.map(x=>x*k)
const luminance=rgb=>rgb.reduce((sum,x,i)=>sum+x*yWeights[i],0)

async function measure(path,points) {
  const data=readFileSync(path)
  const bytes=data.buffer.slice(data.byteOffset,data.byteOffset+data.length)
  const {rgba,width,height,scene,info}=await developRaw(bytes,'scene')
  if(scene.whiteBalanceSource!=='camera')throw Error('No camera white balance available for '+path)
  const limit=scene.clipLevels.map(x=>65535*x*.999)
  const clipped=[],samples=[]
  for(const [u,v] of points) {
    const x=Math.floor(u*width),y=Math.floor(v*height)
    if(x<radius||x>=width-radius||y<radius||y>=height-radius)throw Error('Patch outside image.')
    const sum=[0,0,0]
    let count=0
    for(let j=y-radius;j<=y+radius;j++)for(let i=x-radius;i<=x+radius;i++) {
      const p=4*(j*width+i)
      for(let c=0;c<3;c++)sum[c]+=rgba[p+c]
      if(rgba[p]>=limit[0]||rgba[p+1]>=limit[1]||rgba[p+2]>=limit[2])count++
    }
    samples.push(scale(sum,1/(65535*n)))
    clipped.push(count)
  }
  return {samples,clipped,scene,width,height,iso:info.iso}
}

function characterize(scene,patches,targetY,id,profile,fixed) {
  const settings={cameraProfile:id}
  // As in the native eyedropper, undo the gains stored in the sensor planes.
  // Use the entire patch mean here to suppress noise in the calibration.
  const neutral=patches[gray].map((x,i)=>x/scene.clipLevels[i])
  const point=fixed??engine.cameraPlan(scene,settings,neutral)
  if(!point||Math.abs(point.wbTint)>150||point.kelvin<2000||point.kelvin>25000)throw Error('Unusable neutral.')
  settings.kelvin=Math.round(point.kelvin)
  settings.wbTint=Math.round(point.wbTint*10)/10
  const balance=engine.cameraPlan(scene,settings)
  const y=luminance(engine.sceneSample(patches[gray],settings,scene))
  settings.exposure=Math.log2(targetY/y)
  if(!Number.isFinite(settings.exposure)||Math.abs(settings.exposure)>5||balance.limited)throw Error('Anchor out of bounds.')
  function render(flags) {
    const s={...settings,...flags}
    return patches.map(rgb=>{
      const camera=engine.sceneSample(rgb,s,scene)
      return Array.from(engine.profileSample(camera,s,scene))
    })
  }
  const variants={matrix:render({})}
  const calibrated={hueSatMap:!!profile?.hueSatMap}
  if(calibrated.hueSatMap)variants.map=render(calibrated)
  if(fixed)return {ev:settings.exposure,weight:balance.weight,variants}
  if(profile?.lookTable)variants.look=render({...calibrated,profileLook:true})
  if(profile?.toneCurve?.some((v,i,p)=>i%2&&v!==p[i-1]))variants.tone=render({...calibrated,profileTone:true})
  if(profile?.exposureOffset)variants.offset=render({...calibrated,profileExposure:true})
  return {kelvin:balance.kelvin,tint:balance.wbTint,weight:balance.weight,ev:settings.exposure,variants}
}

function withProfile(scene,patches,targetY,{path,sha256},fixed,noFlat) {
  const profile=parseCameraProfile(readFileSync(path),scene.model)
  if(profile.hueSatWarning||profile.lookWarning)throw Error('Unsupported table in '+path)
  cameraProfiles.set(sha256,profile)
  const develop=(samples,preset,dcp=profile)=>characterize(scene,samples,targetY,sha256,dcp,preset)
  const result=develop(patches)
  result.name=profile.name
  if(profile.exposureOffset)result.offset=profile.exposureOffset
  if(noFlat)result.variants.noFlat=develop(noFlat).variants.map
  if(result.variants.map) {
    if(fixed) {
      const nominal=develop(patches,fixed)
      result.variants.fixedMap=nominal.variants.map
      result.fixedK=fixed.kelvin
      result.fixedTint=fixed.wbTint
      result.fixedWeight=nominal.weight
      result.fixedEV=nominal.ev
    }
    // Force each endpoint for the map only. The solved white point and
    // interpolated calibration matrices stay the same for all three reads.
    const {hueSatMap}=profile
    if(hueSatMap.tables.length!==2||profile.temperatures[0]>=profile.temperatures[1])throw Error('Expected ordered maps.')
    result.low=profile.temperatures[0]
    result.high=profile.temperatures[1]
    for(const [i,table] of hueSatMap.tables.entries()){
      const single={...profile,hueSatMap:{...hueSatMap,tables:[table]}}
      cameraProfiles.set(sha256,single)
      const read=develop(patches,null,single)
      if(read.kelvin!==result.kelvin||read.ev!==result.ev||read.tint!==result.tint)throw Error('Map changed calibration.')
      result.variants[i?'highOnly':'lowOnly']=read.variants.map
    }
  }
  cameraProfiles.delete(sha256)
  return result
}

const sources=[]
async function capture(job) {
  const {samples,clipped,scene,width,height,iso}=await measure(job.path,job.points)
  let patches=samples
  if(job.flat){
    const flat=await measure(job.flat,job.points)
    if(width!==flat.width||height!==flat.height||flat.clipped.some(Boolean))throw Error('Unusable flat field.')
    patches=samples.map((rgb,i)=>scale(rgb,flat.samples[gray][1]/flat.samples[i][1]))
    sources.push({scene,patches,job})
  }
  if(clipped[gray])throw Error('The anchor patch is clipped.')
  const profiles={Base:characterize(scene,patches,job.targetY,'')}
  if(scene.embeddedProfile)profiles.Embedded=characterize(scene,patches,job.targetY,'embedded',scene.embeddedProfile)
  for(const [name,profile] of Object.entries(job.profiles)){
    const noFlat=job.flat&&name==='RT'?samples:null
    profiles[name]=withProfile(scene,patches,job.targetY,profile,job.fixed,noFlat)
  }
  return {width,height,iso,clipped,profiles}
}

// A numerical interpolation check, kept separate from the photographs.
// Remove baked-in WB and match green to reference gray Y under each light.
// A common half-exposure keeps the simulated sensor below saturation.
function intermediate() {
  if(sources.length!==2||sources.some(x=>x.scene.model!==sources[0].scene.model))throw Error('Expected matching RAWs.')
  const {job,scene}=sources[0]
  const relative=sources.map(({scene,patches,job})=>{
    const gain=job.targetY*scene.clipLevels[1]/patches[gray][1]
    return patches.map(rgb=>rgb.map((x,i)=>x*gain/scene.clipLevels[i]))
  })
  const patches=relative[0].map((rgb,n)=>rgb.map((x,i)=>{
    const value=.25*(x+relative[1][n][i])
    if(value>=1)throw Error('Clipped simulated sensor.')
    return value*scene.clipLevels[i]
  }))
  return withProfile(scene,patches,mix.targetY,job.profiles.RT)
}

const report={}
for(const job of jobs)report[job.id]=await capture(job)
if(mix)report.mix=intermediate()
process.stdout.write(JSON.stringify(report))
