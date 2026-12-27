import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {parseCameraProfile} from '../lib/camera-profile.js'
import {cameraProfiles} from '../lib/local-profiles.js'
import {profileFixture} from './profile-fixture.js'
import {lookTags,renderingTags} from './profile-look-fixture.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const camera={cameraProfile:'embedded',hueSatMap:true}
const all={...camera,profileLook:true,profileTone:true,profileExposure:true}
const apply=(m,c)=>[0,1,2].map(i=>m[i]*c[0]+m[i+3]*c[1]+m[i+6]*c[2])
const close=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' differs from '+b)
const matches=(a,b,tol)=>a.forEach((x,i)=>close(x,b[i],tol))
function source(patch={}) {
  const embeddedProfile=parseCameraProfile(profileFixture({...renderingTags,...patch}))
  return {model:embeddedProfile.model,embeddedProfile,whiteBalanceSource:'camera',
    cameraMatrix:[1,0,0,0,1,0,0,0,1],whiteBalance:[1,1,1],headroom:1,clipLevels:[.9,1,.8]}
}

test('Profile exposure is additive in linear light, including at user limits, with raw headroom intact',()=>{
  const scene=source()
  const s={...all,kelvin:4000,temperature:19,calibration:[[10,-35],[20,12],[-8,10]]}
  const rgb=[.35,.21,.13]
  for(const exposure of [-5,0,.7,5]){
    const original=engine.sceneSample(rgb,{...s,profileExposure:false,exposure},scene)
    const actual=engine.sceneSample(rgb,{...s,exposure},scene)
    matches(actual,original.map(x=>x*2**(-.75)),2e-5)
  }
  const neutral=engine.scenePlan(camera,scene)
  const adjusted=engine.scenePlan(all,scene)
  assert.equal(neutral.profile,null)
  assert.deepEqual(neutral.input,adjusted.input)
  assert.deepEqual(neutral.map.toProPhoto,adjusted.map.toProPhoto)
  assert.equal(adjusted.map.tables,neutral.map.tables)
  assert.equal(engine.scenePlan({profileTone:true,profileLook:true},scene).profile,null)
})

test('Meter and Auto include profile EV once but ignore post-exposure looks, with and without a map',()=>{
  const scene=source()
  const img={scene,width:1,height:1,raw16:new Uint16Array([17500,11400,11500,65535])}
  const rgb=Array.from(img.raw16.slice(0,3),x=>x/65535)
  for(const hueSatMap of [true,false]){
    const base=engine.sceneMeter(img,{...camera,hueSatMap})
    for(const exposure of [-2,0,.75,3]){
      const s={...all,hueSatMap,exposure}
      const reading=engine.sceneMeter(img,s)
      close(reading.exposure,base.exposure+.75)
      close(reading.peak,Math.max(...engine.sceneSample(rgb,s,scene)))
      assert.equal(reading.aboveWhite,Number(reading.peak>1))
      assert.equal(reading.clipped,base.clipped)
      assert.deepEqual(reading,engine.sceneMeter(img,{...s,profileLook:false,profileTone:false}))
    }
  }
})

test('The SDR spline is natural and sampled once across exposure and white balance changes',()=>{
  const scene=source()
  const settings={...camera,profileTone:true}
  const p=engine.scenePlan(settings,scene).profile
  const w=engine.scenePlan({...settings,kelvin:5500,wbTint:6,exposure:2},scene).profile
  assert.equal(w.curve,p.curve)
  assert.equal(p.look,null)
  // Exact piecewise polynomial for (0,0), (1/2,3/4), (1,1).
  for(const x of [0,.0001,.0123,.125,.25,.49,.5,.7,.86,1,1.6]){
    const expected=x<=.5?1.75*x-x**3:x<1?1-.25*(1-x)-(1-x)**3:x
    matches(engine.profileSample([x,x,x],settings,scene),[expected,expected,expected],1e-6)
  }
  const early=source({50940:[11,[0,0,.5,.2,.97,1]]})
  matches(engine.profileSample([.99,.99,.99],settings,early),[1,1,1],1e-6)
  const narrow=source({50940:[11,[0,0,1e-39,.1,.8,.6,1,1]]})
  assert.ok(engine.scenePlan(settings,narrow).profile.curve.every(x=>x>=0&&x<=1))
})

test('An 8192-knot DCP fits shared spline storage and leaves adjacent engine buffers intact',()=>{
  const points=n=>Array.from({length:n},(_,i)=>i/(n-1)).flatMap(x=>[x,x*x])
  const previous=engine.renderLut({saturation:33})
  const scene=source({50940:[11,points(8192)]})
  assert.equal(scene.embeddedProfile.toneCurve.length,16384)
  const s={...camera,profileTone:true}
  assert.ok(engine.scenePlan(s,scene).profile.curve.every(x=>x>=0&&x<=1))
  matches(engine.profileSample([.75,.75,.75],s,scene),[.5625,.5625,.5625],1e-6)
  assert.deepEqual(engine.renderLut({saturation:33}),previous)
  const oversized=source({50940:[11,points(8193)]})
  assert.equal(oversized.embeddedProfile.toneCurve,null)
  assert.match(oversized.embeddedProfile.lookWarning,/tone curve/)
  assert.equal(engine.scenePlan(s,oversized).profile,null)
})

test('ProPhoto look precedes the hue-preserving tone curve, with no interpolation between lights',()=>{
  const scene=source(lookTags({dims:[1,2,1],sample:()=>[120,.5,1]}))
  const p=engine.scenePlan(all,scene).profile
  // Saturation halved about the peak and hue rotated by 120 degrees.
  const input=apply(p.fromProPhoto,[.34,.17,.03])
  const mapped=[.185,.34,.255]
  const spline=x=>1.75*x-x**3
  const lo=spline(mapped[0]),hi=spline(mapped[1])
  const expected=[lo,hi,lo+(hi-lo)*(.255-.185)/(.34-.185)]
  for(const kelvin of [2856,4250,6504]){
    const s={...all,kelvin}
    const sample=cfg=>apply(p.toProPhoto,engine.profileSample(input,cfg,scene))
    matches(sample({...s,profileTone:false}),mapped)
    matches(sample(s),expected)
  }
  const inverse=apply(p.toProPhoto,apply(p.fromProPhoto,[-.2,.4,1.4]))
  matches(inverse,[-.2,.4,1.4],1e-6)
  assert.throws(()=>engine.profileSample([NaN,0,0],all,scene),/P3/)
})

test('Value encoding changes both the look lookup and adjustment, preserving peak energy over white',()=>{
  const encode=v=>1.055*v**(1/2.4)-.055
  const decode=v=>((v+.055)/1.055)**2.4
  const settings={...camera,profileLook:true}
  for(const encoding of [0,1]){
    const scene=source(lookTags({dims:[1,2,2],encoding,sample:(h,s,v)=>[0,1,1-.5*s*v]}))
    const p=engine.scenePlan(settings,scene).profile
    for(const x of [.25,.64,1,1.5]){
      const input=apply(p.fromProPhoto,[x,0,0])
      const v=encoding?encode(Math.min(1,x)):Math.min(1,x)
      const newValue=v*(1-.5*v)
      const expected=(encoding?decode(newValue):newValue)*Math.max(1,x)
      const actual=engine.profileSample(input,settings,scene)
      matches(apply(p.toProPhoto,actual),[expected,0,0])
    }
  }
})

test('Refreshing an older profile under its original id invalidates cached plans without changing saved edits',()=>{
  const id='a'.repeat(64)
  const scene=source()
  const {lookTable,toneCurve,exposureOffset,...old}=scene.embeddedProfile
  const settings={...all,cameraProfile:id}
  try {
    cameraProfiles.set(id,old)
    const before=engine.scenePlan(settings,scene)
    assert.equal(before.profile,null)
    cameraProfiles.set(id,scene.embeddedProfile)
    const next=engine.scenePlan(settings,scene)
    assert.equal(next.profile.look,lookTable)
    assert.ok(next.profile.curve)
    assert.deepEqual(engine.scenePlan({...camera,cameraProfile:id},scene),before)
  } finally {cameraProfiles.delete(id)}
})
