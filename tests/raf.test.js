import test from 'node:test'
import assert from 'node:assert/strict'
import {isXTransRaf} from '../lib/raf.js'
import {developRaw} from '../lib/raw-decode.js'
import {decodeRaw} from '../lib/raw.js'
import {dngFixture} from './raw-fixture.js'
import {dualDngFixture} from './profile-fixture.js'

function rafHeader() {
  const bytes = new Uint8Array(220).subarray(11)
  bytes.set(new TextEncoder().encode('FUJIFILMCCD-RAW '))
  const data = new DataView(bytes.buffer,bytes.byteOffset)
  data.setUint32(92,148)
  data.setUint32(96,52)
  data.setUint32(148,2)
  data.setUint16(152,0x0130)
  data.setUint16(154,4)
  data.setUint16(160,0x0131)
  data.setUint16(162,36)
  bytes.set([
    1,0,2,1,2,0, 2,1,1,0,1,1, 0,1,1,2,1,1,
    1,2,0,1,0,2, 0,1,1,2,1,1, 2,1,1,0,1,1,
  ],164)
  return bytes
}

test('RAF acceleration requires a complete X-Trans tag in the bounded metadata directory',()=>{
  const bytes = rafHeader()
  assert.ok(isXTransRaf(bytes))
  assert.ok(isXTransRaf(bytes.slice().buffer))
  for (let n=0; n<200; n++) assert.equal(isXTransRaf(bytes.subarray(0,n)),false)
  for (const [offset,value] of [[0,0],[92,255],[99,51],[150,1],[155,99],[161,48],[163,35],[164,0],[165,3]]) {
    const changed = bytes.slice()
    changed[offset] = value
    assert.equal(isXTransRaf(changed),false,'Byte '+offset)
  }
})

test('Interactive mode preserves normal demosaicing for a Bayer DNG', async()=>{
  const input = dngFixture()
  const full = await developRaw(input,'scene')
  const draft = await developRaw(input,'scene',{preview:true})
  assert.equal(draft.rawPreview,false)
  assert.deepEqual(draft,full)
  assert.equal(full.scene.model,full.info.model)
  assert.equal(full.scene.embeddedProfile,undefined)
})

test('Dual DNG metadata reaches both the scene and its fit proxy', async()=>{
  const result = await developRaw(dualDngFixture(),'scene',{preview:true})
  assert.equal(result.rawPreview,false)
  assert.equal(result.sceneProxy.scene,result.scene)
  assert.equal(result.scene.model,result.info.model)
  assert.deepEqual(result.scene.embeddedProfile.temperatures,[2856,6504])
})

test('A cancelled development never opens a worker', async()=>{
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(decodeRaw(new Blob(), 'scene', {signal:controller.signal}), {name:'AbortError'})
})
