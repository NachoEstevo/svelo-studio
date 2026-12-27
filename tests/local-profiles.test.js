import test from 'node:test'
import assert from 'node:assert/strict'
import {readDngCamera} from '../lib/camera-profile.js'
import {activeProfile,cameraProfiles,loadProfiles,prepareProfile,stageProfiles} from '../lib/local-profiles.js'
import {dualDngFixture,profileFixture} from './profile-fixture.js'

const model = 'Luma Generated RGGB'
const scene = overrides => ({
  model,whiteBalanceSource:'camera',...readDngCamera(dualDngFixture(overrides),model),
})
const file = overrides => new Blob([profileFixture(overrides)])
const settings = cameraProfile => ({cameraProfile})
const history = (...ids) => ({process:'scene',history:ids.map(id=>({settings:settings(id)}))})
const cc = [1,.1,0,0,1,0,0,0,1]
const gains = [1,1.1,1.3]

test.afterEach(()=>cameraProfiles.clear())

test('An external DCP gets matching per-body calibration in its own sensor order',async()=>{
  const camera = scene({50723:[10,cc],50727:[5,gains],50931:[2,'body'],50932:[2,'different']})
  const reversed = await prepareProfile(file({50778:[3,[21]],50779:[3,[17]],50932:[2,'body']}),model)
  const different = await prepareProfile(file(),model)
  loadProfiles([reversed,different])
  const active = activeProfile(camera,settings(reversed.id))
  assert.deepEqual(active.temperatures,[6504,2856])
  assert.deepEqual(active.calibrationTemperatures,[2856,6504])
  assert.deepEqual(active.calibrationMatrices[0],cc)
  assert.deepEqual(active.analogBalance,gains)
  assert.equal(reversed.profile.calibrationMatrices,undefined)
  for (const id of ['embedded',different.id]) {
    const profile = activeProfile(camera,settings(id))
    assert.equal(profile.calibrationMatrices,undefined)
    assert.deepEqual(profile.analogBalance,gains)
  }
})

test('Single-light DNG calibration stays fixed across both external illuminants',async()=>{
  const camera = scene({50722:null,50779:null,50723:[10,cc],50727:[5,gains]})
  const entry = await prepareProfile(file(),model)
  loadProfiles([entry])
  assert.equal(activeProfile(camera,settings('embedded')),null)
  const result = activeProfile(camera,settings(entry.id))
  assert.deepEqual(result.calibrationMatrices,[cc,cc])
  assert.equal(result.calibrationTemperatures,undefined)
  assert.deepEqual(result.analogBalance,gains)
})

test('A restored project verifies the camera and every required DCP before publishing any',async()=>{
  const camera = scene()
  const a = await prepareProfile(file(),model)
  const other = file({50708:[2,'Luma Other']})
  const b = await prepareProfile(other,'Luma Other')
  const data = history('embedded',a.id,b.id)
  const files = new Map([[a.id,file()],[b.id,other]])
  await assert.rejects(stageProfiles(camera,data),/missing DCP/)
  await assert.rejects(stageProfiles(camera,data,files),/different camera/)
  await assert.rejects(stageProfiles({...camera,whiteBalanceSource:'automatic'},data,files),/white balance/)
  await assert.rejects(stageProfiles(scene({50779:null}),data,files),/does not match/)
  await assert.rejects(prepareProfile(file({50936:[2,'other']}),model,a.id),/exact DCP/)
  assert.deepEqual(await stageProfiles(camera,history('',a.id,a.id),files),[a])
  assert.equal(cameraProfiles.size,0)
  loadProfiles([a,b])
  assert.equal(activeProfile(camera,settings('')),null)
  assert.equal(activeProfile(camera,settings(b.id)),null)
  await assert.rejects(stageProfiles(camera,data,files),/does not match/)
  assert.deepEqual(await stageProfiles(camera,history('embedded',a.id)),[])
})
