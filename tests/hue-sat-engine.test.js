import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {parseCameraProfile} from '../lib/camera-profile.js'
import {cameraProfiles} from '../lib/local-profiles.js'
import {mapTags,profileFixture} from './profile-fixture.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const mapped={cameraProfile:'embedded',hueSatMap:true}
const creative={exposure:.65,temperature:-21,tint:8,calibration:[[20,35],[-25,2],[10,-2]]}
function source(options) {
  const embeddedProfile=parseCameraProfile(profileFixture(options?mapTags(options):{}))
  return {model:embeddedProfile.model,embeddedProfile,whiteBalanceSource:'camera',
    cameraMatrix:[1,0,0,0,1,0,0,0,1],whiteBalance:[1,1,1],headroom:1,clipLevels:[.9,1,.8]}
}
const close=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`)
const apply=(m,c)=>[0,1,2].map(i=>m[i]*c[0]+m[i+3]*c[1]+m[i+6]*c[2])
const encode=v=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055
const decode=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4

// Independent double precision reference. Sum all eight corner contributions
// for each light directly, then convert HSV by explicit sextants.
function reference(rgb,{balanced,map}) {
  const base=apply(balanced,rgb)
  const positive=apply(map.toProPhoto,rgb).map(x=>Math.max(x,0))
  const peak=Math.max(...positive),chroma=peak-Math.min(...positive)
  if(chroma<=1e-7*peak)return base
  const i=positive.indexOf(peak)
  const hue=(6+2*i+(positive[(i+1)%3]-positive[(i+2)%3])/chroma)%6
  const sat=chroma/peak
  const value=map.encoding?encode(Math.min(1,peak)):Math.min(1,peak)
  const [H,S,V]=map.dims
  const [x,y,z]=[hue/6*H,sat*(S-1),value*(V-1)]
  const neighbors=p=>[[Math.floor(p),1-p%1],[Math.floor(p)+1,p%1]]
  const adjustment=[0,0,0]
  map.tables.forEach((table,index)=>{
    const weight=map.tables.length===1?1:index?map.weight:1-map.weight
    for(const [v,vw] of neighbors(z))for(const [h,hw] of neighbors(x))for(const [s,sw] of neighbors(y)){
      if(!sw||!vw||!hw)continue
      const start=3*((v*H+h%H)*S+s)
      for(let k=0;k<3;k++)adjustment[k]+=table[start+k]*sw*hw*vw*weight
    }
  })
  const [shift,sScale,vScale]=adjustment
  const h=(6+hue+shift/60)%6
  const s=Math.min(1,sat*sScale),v=Math.min(1,value*vScale)
  const top=(map.encoding?decode(v):v)*Math.max(1,peak)
  const low=top*(1-s),down=top*(1-s*(h%1)),up=top*(1-s*(1-h%1))
  const output=[[top,up,low],[down,top,low],[low,top,up],[low,down,top],[up,low,top],[top,low,down]][Math.floor(h)]
  const delta=apply(map.fromProPhoto,output.map((x,k)=>x-positive[k]))
  return base.map((x,k)=>x+delta[k])
}

test('Camera to ProPhoto uses D50 and precedes exposure, color offsets and calibration',()=>{
  const scene=source({})
  const {map,input}=engine.scenePlan(mapped,scene)
  const adjusted=engine.scenePlan({...mapped,...creative},scene)
  assert.deepEqual(map.toProPhoto,adjusted.map.toProPhoto)
  assert.equal(map.tables,adjusted.map.tables)
  // Independent path through XYZ and Bradford D65 to D50 (CSS Color 4).
  const p3=[.48657095,.22897456,0,.26566769,.69173852,.04511338,.19821729,.07928691,1.04394437]
  const adapt=[1.04792979,.02962781,-.00924304,.02294687,.99043443,.01505519,-.05019227,-.01707380,.75187428]
  const pro=[.79776664,.28807483,0,.13518130,.71183523,0,.03134773,.00008994,.82510460]
  for(const rgb of [[1,0,0],[0,1,0],[0,0,1],[-.1,.4,1.6]]){
    const c=apply(map.toProPhoto,rgb)
    const d50=apply(adapt,apply(p3,apply(input,rgb)))
    apply(pro,c).forEach((x,k)=>close(x,d50[k],1e-6))
    const expected=apply(adjusted.balanced,rgb)
    apply(adjusted.map.fromProPhoto,c).forEach((x,k)=>close(x,expected[k],1e-6))
  }
})

test('Blood matches double precision trilinear correction across light sources, axes and encodings',()=>{
  for(const options of [{dims:[1,2,1],tables:[()=>[-210,.85,1]]},{dims:[12,4,1]},
    {dims:[9,7,4]},{dims:[9,7,4],encoding:1},{dims:[9,7,4],encoding:1,compact:true}]){
    const scene=source(options)
    const [a,b]=scene.embeddedProfile.temperatures
    for(const [kelvin,weight] of [[2300,0],[2*a*b/(a+b),.5],[7600,1],[0,null]]){
      const s={...mapped,...creative,kelvin,wbTint:12}
      const plan=engine.scenePlan(s,scene)
      if(weight!==null)close(plan.map.weight,weight)
      for(const rgb of [[0,0,0],[.6,.14,.17],[0,.6,.1],[.08,.01,.8],[.1,1.05,1.3],
        [.17,.7,.49],[-.7,.4,.34],[.0001,.001,.0008],[1,0,1],[1,1,0]]){
        const expected=reference(rgb,plan)
        engine.sceneSample(rgb,s,scene).forEach((x,k)=>close(x,expected[k]))
      }
    }
  }
})

test('Old settings, missing maps and identity tables preserve the exact camera transform',()=>{
  const scene=source({encoding:1,tables:[()=>[0,1,1],()=>[0,1,1]]})
  const legacy={cameraProfile:'embedded',kelvin:4400}
  assert.equal(engine.scenePlan(legacy,scene).map,null)
  assert.equal(engine.scenePlan(mapped,source()).map,null)
  assert.equal(engine.scenePlan({hueSatMap:true},scene).map,null)
  const rgb=[1.1,-.1,.03]
  const old=engine.sceneSample(rgb,legacy,scene)
  for(const hueSatMap of [true,false])assert.deepEqual(engine.sceneSample(rgb,{...legacy,hueSatMap},scene),old)
  assert.throws(()=>engine.sceneSample([NaN,0,1]),/camera RGB/)
})

test('Meter agrees with live and zero-EV samples when source, white point and table change',()=>{
  const scene=source({encoding:1})
  const image={scene,width:1,height:1,raw16:new Uint16Array([62000,21000,12000,65535])}
  function measure(settings,clipped){
    const rgb=Array.from(image.raw16.slice(0,3),x=>x/65535)
    const peak=Math.max(...engine.sceneSample(rgb,settings,scene))
    const result=engine.sceneMeter(image,settings)
    close(result.peak,peak)
    assert.equal(result.aboveWhite,Number(peak>1))
    assert.equal(result.clipped,clipped)
    return result.exposure
  }
  const s={...mapped,...creative,kelvin:4750}
  const auto=measure(s,1)
  assert.equal(measure({...s,exposure:-3},1),auto)
  image.raw16.set([2100,32000,19100])
  measure(s,0)
  measure({...s,kelvin:2500},0)
  const id='c'.repeat(64)
  const local={...s,cameraProfile:id}
  try{
    const {hueSatMap,...legacy}=scene.embeddedProfile
    cameraProfiles.set(id,legacy)
    assert.equal(engine.scenePlan(local,scene).map,null)
    cameraProfiles.set(id,scene.embeddedProfile)
    assert.equal(engine.scenePlan(local,scene).map.tables,hueSatMap.tables)
    measure(local,0)
    cameraProfiles.set(id,source({dims:[36,16,16],tables:[()=>[80,.65,1]]}).embeddedProfile)
    assert.notDeepEqual(engine.sceneSample([.1,.5,.2],local,scene),engine.sceneSample([.1,.5,.2],s,scene))
    measure(local,0)
    measure(s,0)
  }finally{cameraProfiles.delete(id)}
})
