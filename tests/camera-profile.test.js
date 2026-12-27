import test from 'node:test'
import assert from 'node:assert/strict'
import {cameraMatches,embeddedCameraBasis,embeddedCameraProfile,parseCameraProfile,readCameraProfile,
  validateCameraProfile} from '../lib/camera-profile.js'
import {dualDngFixture,profileFixture} from './profile-fixture.js'
import {dngFixture} from './raw-fixture.js'

const model = 'Luma Generated RGGB'
const identity = [1,0,0,0,1,0,0,0,1]
const calibration = [1.2,0,0,0,1,0,0,0,.9]

test('DCP parsing handles either byte order and offset views without altering signed matrix values',async()=>{
  const expected = parseCameraProfile(profileFixture(),model)
  assert.equal(expected.name,'Luma Dual')
  assert.equal(expected.model,model)
  assert.equal(expected.embedPolicy,3)
  assert.deepEqual(expected.illuminants,[17,21])
  assert.deepEqual(expected.temperatures,[2856,6504])
  assert.deepEqual(expected.colorMatrices[0].slice(0,3),[3,-1.33,-.48])
  assert.equal(expected.forwardMatrices[1][8],.7139)
  const big = profileFixture({},false)
  const padded = new Uint8Array(big.byteLength+13)
  padded.set(new Uint8Array(big),7)
  assert.deepEqual(parseCameraProfile(padded.subarray(7,-6)),expected)
  assert.deepEqual(await readCameraProfile(new Blob([big]),model),expected)
  assert.deepEqual(embeddedCameraProfile(dualDngFixture(),model),expected)
  assert.equal(validateCameraProfile(expected,model),expected)
})

test('Preserves reversed endpoint order and accepts a complete color-only pair',()=>{
  const profile = parseCameraProfile(profileFixture({
    50778:[3,[21]],50779:[3,[17]],50964:null,50965:null,50936:[1,'灯'],50941:null,
  }))
  assert.equal(profile.name,'灯')
  assert.deepEqual(profile.temperatures,[6504,2856])
  assert.equal(profile.colorMatrices[0][0],3)
  assert.equal(profile.forwardMatrices,null)
  assert.equal(profile.embedPolicy,0)
  assert.deepEqual(parseCameraProfile(profileFixture({50778:[3,[20]],50779:[3,[22]]})).temperatures,[5503,7504])
})

test('Camera names tolerate spacing and case but require the correct make and full model',async()=>{
  const file = profileFixture({50708:[2,'FUJIFILM X-T3']})
  const profile = parseCameraProfile(file,'Fujifilm XT3')
  assert.equal(cameraMatches(profile,'Fuji X-T3'),true)
  for (const other of ['','X-T3','FUJIFILM X-T30','FUJIFILM X-T3 II','Another X-T3']) {
    assert.equal(cameraMatches(profile,other),false)
    assert.throws(()=>validateCameraProfile(profile,other),/different camera/)
  }
  await assert.rejects(readCameraProfile(new Blob([file]),model),/different camera/)
  assert.equal(embeddedCameraProfile(dualDngFixture(),'Luma Other'),null)
})

test('DNG camera-specific calibration requires exact matching signatures, analog gains are independent',()=>{
  const tags = {50723:[10,calibration],50727:[5,[1,1.25,1.5]]}
  const input = embeddedCameraProfile(dualDngFixture(tags))
  assert.deepEqual(input.analogBalance,[1,1.25,1.5])
  assert.deepEqual(input.calibrationMatrices,[calibration,identity])
  const signed = {...tags,50931:[2,'v2'],50932:[2,'v2']}
  const match = embeddedCameraProfile(dualDngFixture(signed))
  assert.equal(match.calibrationSignature,'v2')
  assert.deepEqual(match.calibrationMatrices,input.calibrationMatrices)
  const mismatch = embeddedCameraProfile(dualDngFixture({...signed,50931:[2,'v2 ']}))
  assert.equal(mismatch.calibrationMatrices,undefined)
  assert.deepEqual(mismatch.analogBalance,input.analogBalance)
  const external = parseCameraProfile(profileFixture(signed))
  assert.equal(external.analogBalance,undefined)
  assert.equal(external.calibrationMatrices,undefined)
  assert.equal(embeddedCameraProfile(dualDngFixture({50727:[5,[1,0,1]]})),null)
})

test('Missing or unsupported embedded data leaves the normal RAW decode available',()=>{
  assert.equal(embeddedCameraProfile(dngFixture()),null)
  assert.equal(embeddedCameraProfile(dualDngFixture({50706:null})),null)
  assert.equal(embeddedCameraProfile(dualDngFixture({50879:[3,[1]]})),null)
  assert.equal(embeddedCameraProfile(profileFixture()),null)
  assert.equal(embeddedCameraProfile(new ArrayBuffer(3)),null)
  assert.throws(()=>parseCameraProfile(dualDngFixture()),/header/)
  for (const overrides of [
    {50708:null},{50708:[2,'a\0b']},{50779:null},{50779:[3,[0]]},{50779:[3,[255]]},
    {50779:[3,[17]]},{50721:null},{50721:[10,Array(12).fill(1)]},{50722:[10,Array(9).fill(1)]},
    {50941:[4,[4]]},{50964:null},{50965:[10,identity]},
  ]) {
    assert.throws(()=>parseCameraProfile(profileFixture(overrides)))
    assert.equal(embeddedCameraProfile(dualDngFixture(overrides)),null)
  }
})

test('DNG camera basis uses one daylight endpoint with analog gain after camera calibration',()=>{
  const daylight = embeddedCameraProfile(dualDngFixture()).colorMatrices[1]
  assert.deepEqual(embeddedCameraBasis(dngFixture(),model),daylight)
  assert.deepEqual(embeddedCameraBasis(dualDngFixture(),model),daylight)
  const cc = [1,.5,0,0,1,0,0,0,1]
  const dng = dualDngFixture({50724:[10,cc],50727:[5,[2,1,1]]})
  const basis = embeddedCameraBasis(dng,model)
  assert.deepEqual(basis.slice(0,3),daylight.slice(0,3).map((v,i)=>2*v+daylight[i+3]))
  assert.deepEqual(basis.slice(3),daylight.slice(3))
  assert.equal(embeddedCameraBasis(dng,'Other'),null)
  assert.equal(embeddedCameraBasis(profileFixture()),null)
  assert.equal(embeddedCameraBasis(dualDngFixture({50722:[10,Array(9).fill(0)]})),null)
})

test('Rejects damaged directory entries, truncated payloads and unbounded files',async()=>{
  const file = profileFixture()
  function damaged(fn) {
    const copy = file.slice(0)
    fn(new DataView(copy))
    assert.throws(()=>parseCameraProfile(copy))
  }
  damaged(v => v.setUint32(4,0xffffffff,true))
  damaged(v => v.setUint16(8,65535,true))
  damaged(v => v.setUint16(10,50721,true)) // duplicate
  damaged(v => v.setUint32(14,0xffffffff,true)) // model byte count
  damaged(v => v.setUint32(18,9,true)) // points into directory
  damaged(v => v.setUint32(v.getUint32(30,true)+4,0,true)) // denominator
  const bytes = new Uint8Array(file)
  for (let n=0; n<bytes.length; n++) assert.throws(()=>parseCameraProfile(bytes.subarray(0,n)))
  await assert.rejects(readCameraProfile({size:16*1024**2+1,arrayBuffer:()=>assert.fail()}),/16 MiB/)
})

test('Revalidates serialized profile data before use',()=>{
  const profile = parseCameraProfile(profileFixture())
  for (const change of [
    {embedPolicy:'3'}, {name:'bad\nlabel'}, {temperatures:[2856,5700]}, {illuminants:['17',21]},
    {calibrationMatrices:[identity]}, {analogBalance:[1,1,Infinity]}, {forwardMatrices:[]},
    {colorMatrices:[identity,identity.with(4,NaN)]},
  ]) assert.throws(()=>validateCameraProfile({...profile,...change},model))
})
