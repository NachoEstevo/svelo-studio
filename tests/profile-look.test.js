import test from 'node:test'
import assert from 'node:assert/strict'
import {embeddedCameraProfile,parseCameraProfile,validateCameraProfile} from '../lib/camera-profile.js'
import {cameraProfiles,loadProfiles,prepareProfile,profileNeedsFile,stageProfiles} from '../lib/local-profiles.js'
import {packProject,readProject} from '../lib/project.js'
import {validateHistory} from '../lib/project-settings.js'
import {applyStyle,defaults,newEdits,styleFrom} from '../lib/settings.js'
import {dualDngFixture,profileFixture} from './profile-fixture.js'
import {lookTags,renderingTags} from './profile-look-fixture.js'

const model='Luma Generated RGGB'
const parse=patch=>parseCameraProfile(profileFixture({...renderingTags,...patch}),model)
const scene=tags=>({model,whiteBalanceSource:'camera',embeddedProfile:embeddedCameraProfile(dualDngFixture(tags))})
const keys=['profileLook','profileTone','profileExposure']
test.afterEach(()=>cameraProfiles.clear())

test('DCP and embedded DNG keep creative data separate from both calibration maps',()=>{
  const embedded=scene(renderingTags).embeddedProfile
  assert.deepEqual(embedded.lookTable.dims,[19,5,7])
  assert.equal(embedded.lookTable.encoding,1)
  assert.equal(embedded.lookTable.tables.length,1)
  assert.equal(embedded.hueSatMap.tables.length,2)
  assert.equal(embedded.hueSatMap.encoding,0)
  assert.equal(embedded.exposureOffset,-.75)
  assert.deepEqual(embedded.toneCurve,Float32Array.from([0,0,.5,.75,1,1]))
  for(const little of [true,false]){
    const data=profileFixture(renderingTags,little)
    const padded=new Uint8Array(data.byteLength+22)
    padded.set(new Uint8Array(data),11)
    assert.deepEqual(parseCameraProfile(padded.subarray(11,-11)),embedded)
  }
  assert.equal(parse({51109:[5,[.5]]}).exposureOffset,.5)
  assert.equal(parse({51109:[10,[0]]}).exposureOffset,0)
  assert.equal(parse({51109:null}).exposureOffset,null)
  const flat=parse(lookTags({dims:[3,2,1],compact:true,sample:()=>[10,53,.9]}))
  assert.deepEqual(flat.lookTable.tables[0].slice(0,3),Float32Array.of(10,53,1))
  assert.equal(flat.lookTable.encoding,0)
  assert.equal(parse({50940:[11,[0,0,.5,.4,.97,1]]}).toneCurve.length,6)
})

test('A broken optional stage never discards other stages, calibration or camera matrices',()=>{
  const valid=parse()
  const bad={
    exposureOffset:[{51109:[4,[2]]},{51109:[10,[1,2]]},{51109:[10,[-11]]},{51109:[5,[-1]]}],
    toneCurve:[{50940:[10,[0,0,1,1]]},...[[],[0,0],[0,0,1],[0,.2,1,1],[0,0,.5,.4,.5,.7,1,1],
      [0,0,.4,NaN,1,1],[0,0,.4,1.1,1,1],[0,0,.5,.2,1,.9],[0,0,.3,.2,.4,1],
      [0,0,Infinity,1],Array(16386).fill(0)].map(points=>({50940:[11,points]}))],
    lookTable:[{50981:null},{50982:null},{51108:[4,[2]]},{50981:[4,[2,1,4]]},{50982:[11,[0,1,1]]},
      lookTags({sample:()=>[0,65,1]}),lookTags({sample:()=>[0,1,1.1]}),lookTags({sample:()=>[0,NaN,1]})],
  }
  for(const [field,cases] of Object.entries(bad))for(const patch of cases){
    const p=parse(patch)
    assert.equal(p[field],null)
    assert.match(p.lookWarning,/Unsupported/)
    for(const key of ['colorMatrices','hueSatMap',...Object.keys(bad)])if(key!==field)assert.deepEqual(p[key],valid[key])
    assert.equal(validateCameraProfile(p),p)
  }
  const hdr=parse({52551:[7,[1,0,1,0,0,0,0,0]]})
  assert.equal(hdr.toneCurve,null)
  assert.equal(hdr.lookTable,null)
  assert.equal(hdr.exposureOffset,-.75)
  assert.deepEqual(hdr.colorMatrices,valid.colorMatrices)
})

test('Reject out-of-view offsets, oversized arrays, division by zero and damaged local records',()=>{
  for(const [id,field] of [[50940,'toneCurve'],[50982,'lookTable'],[51109,'exposureOffset']]){
    const data=profileFixture(renderingTags), view=new DataView(data)
    let p=10
    while(view.getUint16(p,true)!==id)p+=12
    const bad=[[p+4,0xffffffff],[p+8,8],[p+8,0xffffffff],[p+8,data.byteLength-4]]
    if(id===51109)bad.push([view.getUint32(p+8,true)+4,0])
    for(const [at,value] of bad){
      const copy=data.slice()
      new DataView(copy).setUint32(at,value,true)
      assert.equal(parseCameraProfile(copy)[field],null)
    }
  }
  const valid=parse(), id='d'.repeat(64)
  for(const patch of [{exposureOffset:NaN},{exposureOffset:'1'},{toneCurve:[0,0,1,1]},
    {toneCurve:Float32Array.of(0,0,.5,.5,.4,.3,1,1)},{lookTable:{...valid.lookTable,tables:valid.lookTable.tables.concat(valid.lookTable.tables)}}]){
    loadProfiles([{id,profile:{...valid,...patch}}])
    assert.equal(cameraProfiles.has(id),false)
  }
})

test('Old revisions and copied styles keep creative toggles off and reject invalid settings',()=>{
  const data=newEdits('test')
  data.process='scene'
  const s=data.history[0].settings
  for(const key of keys) {
    assert.equal(s[key],false)
    s[key]=true
    assert.throws(()=>validateHistory(data))
    s.cameraProfile='embedded'
    validateHistory(data)
    assert.equal(styleFrom(s)[key],undefined)
    assert.equal(applyStyle(defaults(),s)[key],false)
    s[key]=1
    assert.throws(()=>validateHistory(data))
    delete s[key]
    delete s.cameraProfile
  }
  validateHistory(data)
})

test('Sidecars store only profile references and relink older caches for any creative redo step',async()=>{
  const file=new Blob([profileFixture(renderingTags)])
  const entry=await prepareProfile(file,model)
  const {id,profile}=structuredClone(entry)
  delete profile.lookTable
  delete profile.toneCurve
  delete profile.exposureOffset
  loadProfiles([{id,profile}])
  const data=newEdits('test')
  data.process='scene'
  data.history[0].settings.cameraProfile=id
  assert.equal(profileNeedsFile(data,id),false)
  const photo={width:8,height:9,name:'test.dng',rating:4,data}
  const original=new Blob([dualDngFixture()])
  for(const key of keys){
    data.history[1]={label:key,settings:{...defaults(),cameraProfile:id,[key]:true}}
    assert.equal(profileNeedsFile(data,id),true)
    await assert.rejects(packProject(photo,original,true),/camera profile/)
    await assert.rejects(stageProfiles(scene(),data),/missing DCP/)
    const copy=structuredClone(data)
    copy.history[1].settings.cameraProfile='embedded'
    copy.history[0].settings.cameraProfile=''
    await assert.rejects(stageProfiles(scene(),copy),/camera profile/)
    assert.deepEqual(await stageProfiles(scene(renderingTags),copy),[])
  }
  const staged=await stageProfiles(scene(),data,new Map([[id,file]]))
  assert.deepEqual(staged,[entry])
  loadProfiles(staged)
  assert.equal(profileNeedsFile(data,id),false)
  const project=await readProject(await packProject(photo,original,true))
  assert.deepEqual(project.profiles,[{id,name:profile.name}])
  assert.deepEqual(project.data,data)
})
