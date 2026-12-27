import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {cameraNeutral,pickedBalance} from '../lib/camera-neutral.js'
import {cameraProfiles} from '../lib/local-profiles.js'
import {defaults,applyStyle,styleFrom,newEdits} from '../lib/settings.js'
import {validateHistory} from '../lib/project-settings.js'
import {developRaw} from '../lib/raw-decode.js'
import {dualDngFixture} from './profile-fixture.js'
import {dngFixture} from './raw-fixture.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const raw=await developRaw(dualDngFixture(),'scene')
const {scene}=raw
const embedded={cameraProfile:'embedded'}
const close=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' differs from '+b)
const apply=(m,x)=>[0,3,6].map(i=>m[i]*x[0]+m[i+1]*x[1]+m[i+2]*x[2])
const reversed=pair=>[pair[1],pair[0]]
const id='a'.repeat(64)

test('Single matrix DNG recovers D65 and leaves As Shot exactly unchanged',async()=>{
  const {scene}=await developRaw(dngFixture(),'scene')
  const shot=engine.cameraPlan(scene)
  close(shot.kelvin,6504,3)
  close(shot.wbTint,16,.1)
  const a=engine.scenePlan({},scene),b=engine.scenePlan(defaults(),scene)
  assert.deepEqual(a,b)
  const warm=engine.cameraPlan(scene,{kelvin:8500})
  const cool=engine.cameraPlan(scene,{kelvin:3200})
  assert.ok(warm.matrix[0]>cool.matrix[0]&&warm.matrix[8]<cool.matrix[8])
  assert.equal(engine.cameraPlan({...scene,whiteBalanceSource:'automatic'}),null)
})

test('DCP weights clamp at either end, halfway uses the harmonic mean',()=>{
  const [a,b]=scene.embeddedProfile.temperatures
  const evaluate=kelvin=>engine.cameraPlan(scene,{...embedded,kelvin})
  close(evaluate(2300).weight,0)
  close(evaluate(7600).weight,1)
  close(evaluate(2*a*b/(a+b)).weight,.5)
  assert.notDeepEqual(evaluate(3100).matrix,evaluate(5900).matrix)
})

test('Interpolation order, body calibration and analog balance preserve the same camera neutral',()=>{
  const profile=scene.embeddedProfile
  const sensorCalibration={temperatures:profile.temperatures,analogBalance:[1.07,1,.8],
    calibrationMatrices:[[.98,.02,0,0,1,0,0,0,1],[1,0,0,0,1,0,0,.03,.97]]}
  const source={...scene,sensorCalibration,whiteBalance:[2,1,1.5],headroom:2,clipLevels:[1,.5,.75],
    embeddedProfile:{...profile,...sensorCalibration}}
  cameraProfiles.set(id,{...profile,temperatures:reversed(profile.temperatures),
    illuminants:reversed(profile.illuminants),colorMatrices:reversed(profile.colorMatrices),
    forwardMatrices:reversed(profile.forwardMatrices)})
  try {
    const wb={kelvin:4260,wbTint:9}
    const plan=engine.cameraPlan(source,{...wb,...embedded})
    const reverse=engine.cameraPlan(source,{...wb,cameraProfile:id})
    close(plan.weight,1-reverse.weight)
    plan.matrix.forEach((v,i)=>close(v,reverse.matrix[i]))
    const balanced=plan.neutral.map((v,i)=>v*source.clipLevels[i])
    for(const value of apply(plan.matrix,balanced))close(value,1)
    const recovered=engine.cameraPlan(source,embedded,plan.neutral)
    close(recovered.kelvin,wb.kelvin,.02)
    close(recovered.wbTint,wb.wbTint,.002)
  } finally {cameraProfiles.delete(id)}
})

test('Forward and Bradford paths remain finite at extreme whites and report physical limits',async()=>{
  const inverse=await developRaw(dualDngFixture({50964:null,50965:null}),'scene')
  for(const source of [scene,inverse.scene]){
    for(const kelvin of [2000,2500,3000,4500,6504,12000,25000])for(const wbTint of [-150,0,50,100,150]){
      const settings={...embedded,kelvin,wbTint}
      const plan=engine.cameraPlan(source,settings)
      assert.ok(engine.scenePlan(settings,source).balanced.every(Number.isFinite))
      for(const value of apply(plan.matrix,plan.neutral))close(value,1)
      if(kelvin===2000&&wbTint===150)assert.ok(plan.limited&&plan.wbTint<wbTint)
      if(kelvin===4500&&wbTint===0)assert.equal(plan.limited,false)
    }
  }
})

test('RAW picker uses native planes, honors rotation and rejects clipped, shadow and saturated patches',()=>{
  const image={...raw,raw16:raw.rgba,naturalWidth:raw.width,naturalHeight:raw.height}
  const settings={...embedded,rotation:90,kelvin:3800,wbTint:-20,exposure:3}
  const neutral=cameraNeutral(image,settings,.75,.4)
  for(const value of neutral)close(value,.4,.002)
  const wb=pickedBalance(engine,image,settings,.75,.4)
  close(wb.kelvin,6504,5)
  close(wb.wbTint,16,.2)
  assert.equal(pickedBalance(engine,image,settings,.75,.999),null)
  assert.equal(pickedBalance(engine,image,settings,.75,0),null)
  assert.equal(pickedBalance(engine,image,settings,.25,.45),null)
})

test('Meter, preview and export use the same profile, with no camera ID in copy or presets',()=>{
  const s={...defaults(),...embedded,kelvin:3500,wbTint:8,reconstruction:75}
  const p=engine.cameraPlan(scene,s)
  const calibrated={...scene,matrix:p.matrix}
  assert.deepEqual(engine.scenePlan(s,scene).balanced,engine.scenePlan({},calibrated).balanced)
  assert.deepEqual(engine.sceneMeter(raw.sceneProxy,s),engine.sceneMeter({...raw.sceneProxy,scene:calibrated},{}))
  const style=styleFrom(s)
  assert.equal(style.cameraProfile,undefined)
  const dest=applyStyle({...defaults(),cameraProfile:id},style)
  assert.equal(dest.cameraProfile,id)
  assert.equal(dest.kelvin,3500)
  const edit={...newEdits('raw'),process:'scene'}
  edit.history[0].settings=s
  validateHistory(edit)
  for(const values of [{kelvin:1},{kelvin:25001},{wbTint:151},{reconstruction:-1},{cameraProfile:'file.dcp'}]){
    edit.history[0].settings={...s,...values}
    assert.throws(()=>validateHistory(edit),/settings/)
  }
})
