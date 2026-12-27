import test from 'node:test'
import assert from 'node:assert/strict'
import {autoRawDetail,noiseReading} from '../lib/raw-detail.js'

test('Auto and rendering share each native reading until refinement replaces the frame',()=>{
  let reads=0
  const engine={rawNoise:({raw16})=>{
    reads++
    return {luma:raw16[0]/65535,chroma:.001,confidence:1}
  }}
  const preview={raw16:new Uint16Array([25,0,0,65535]),scene:{xtrans:true}}
  const first=noiseReading(engine,preview)
  const low=autoRawDetail(engine,preview)
  assert.equal(noiseReading(engine,{...preview}),first)
  assert.equal(reads,1)
  const final={...preview,raw16:new Uint16Array([400,0,0,65535])}
  const high=autoRawDetail(engine,final)
  assert.ok(high.denoise>low.denoise)
  assert.equal(high.colorNoise,low.colorNoise)
  assert.equal(high.radius,1.2)
  assert.equal(reads,2)
  assert.deepEqual(autoRawDetail(engine,preview),low)
  assert.equal(reads,2)
})

test('Auto has a bounded fallback and never introduces chroma correction on monochrome frames',()=>{
  const engine={rawNoise:()=>({luma:0,chroma:0,confidence:0})}
  const source={raw16:new Uint16Array(4),scene:{}}
  const fallback=autoRawDetail(engine,source)
  assert.ok(fallback.denoise>0&&fallback.colorNoise>0)
  const mono=autoRawDetail(engine,{...source,scene:{whiteBalanceSource:'monochrome'}})
  assert.deepEqual(mono,{...fallback,colorNoise:0})
  const strong=autoRawDetail({rawNoise:()=>({luma:.1,chroma:.1,confidence:1})},
    {...source,raw16:new Uint16Array(4)})
  assert.ok(strong.denoise<=100&&strong.colorNoise<=100)
  assert.ok(strong.sharpen>=0&&strong.sharpen<fallback.sharpen)
  assert.ok(strong.masking>fallback.masking&&strong.masking<=100)
})
