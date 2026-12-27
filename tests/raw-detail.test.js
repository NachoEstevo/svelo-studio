import test from 'node:test'
import assert from 'node:assert/strict'
import {autoRawDetail,noiseReading} from '../lib/raw-detail.js'

const empty=()=>({luma:0,chroma:0,confidence:0})

test('Auto and rendering share each native reading until refinement replaces the frame',()=>{
  let reads=0,coarse=0
  const engine={rawNoiseScales:()=>{coarse++;return empty()},rawNoise:({raw16})=>{
    reads++
    return {luma:raw16[0]/65535,chroma:.001,confidence:1}
  }}
  const preview={raw16:new Uint16Array([25,0,0,65535]),scene:{xtrans:true}}
  const first=noiseReading(engine,preview)
  assert.equal(coarse,0)
  const low=autoRawDetail(engine,preview)
  assert.deepEqual(noiseReading(engine,preview,true),empty())
  assert.equal(coarse,1)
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
  assert.equal(coarse,2)
})

test('Auto has a bounded fallback and never introduces chroma correction on monochrome frames',()=>{
  const engine={rawNoise:empty,rawNoiseScales:empty}
  const source={raw16:new Uint16Array(4),scene:{}}
  const fallback=autoRawDetail(engine,source)
  assert.ok(fallback.denoise>0&&fallback.colorNoise>0)
  const mono=autoRawDetail(engine,{...source,scene:{whiteBalanceSource:'monochrome'}})
  assert.deepEqual(mono,{...fallback,colorNoise:0})
  const strong=autoRawDetail({rawNoiseScales:empty,rawNoise:()=>({luma:.1,chroma:.1,confidence:1})},
    {...source,raw16:new Uint16Array(4)})
  assert.ok(strong.denoise<=100&&strong.colorNoise<=100)
  assert.ok(strong.sharpen>=0&&strong.sharpen<fallback.sharpen)
  assert.ok(strong.masking>fallback.masking&&strong.masking<=100)
})

test('Auto uses high ISO only with supporting measurements, and handles missing metadata',()=>{
  const noisy={luma:.0008,chroma:.0006,confidence:1}
  const engine={rawNoise:()=>noisy,rawNoiseScales:empty}
  const source={raw16:new Uint16Array(4),scene:{}}
  const low=autoRawDetail(engine,source)
  const dark={...source,scene:{iso:6400}}
  const high=autoRawDetail(engine,dark)
  assert.equal(low.noiseScale,0)
  assert.equal(low.signalDetail,false)
  assert.ok(high.noiseScale>0&&high.denoise>low.denoise&&high.colorNoise>low.colorNoise)
  assert.equal(high.protectSkin,true)
  assert.equal(high.skinRefine,true)
  assert.equal(high.signalDetail,true)
  const mono=autoRawDetail(engine,{...dark,scene:{...dark.scene,whiteBalanceSource:'monochrome'}})
  assert.equal(mono.protectSkin,false)
  assert.equal(mono.skinRefine,false)
  assert.equal(mono.signalDetail,false)
  assert.equal(mono.colorNoise,0)
  const frame={...dark,raw16:new Uint16Array(4)}
  const silent=autoRawDetail({...engine,rawNoise:()=>({...empty(),confidence:1})},frame)
  assert.deepEqual([silent.denoise,silent.colorNoise,silent.noiseScale],[0,0,0])
  assert.equal(silent.signalDetail,false)
  const broad=autoRawDetail({...engine,rawNoiseScales:()=>({...noisy,chroma:.007})},
    {...source,raw16:new Uint16Array(4)})
  assert.ok(broad.noiseScale>0&&broad.noiseScale<=100)
  assert.equal(broad.signalDetail,false)
})

test('Isolated broad color mottling activates chroma cleanup without luminance filtering',()=>{
  const engine={rawNoise:()=>({...empty(),confidence:1}),
    rawNoiseScales:()=>({luma:0,chroma:.005,confidence:1})}
  const auto=autoRawDetail(engine,{raw16:new Uint16Array(4),scene:{}})
  assert.ok(auto.noiseScale>0&&auto.colorNoise>0)
  assert.equal(auto.denoise,0)
  assert.equal(auto.protectSkin,false)
  assert.equal(auto.skinRefine,false)
})
