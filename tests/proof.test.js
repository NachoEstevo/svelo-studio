import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildProof,proofGrid,validateProfile} from '../lib/proof.js'
import {srgb} from '../assets/profiles/srgb.js'

const wasm=readFileSync(new URL('../assets/proof/lcms.wasm',import.meta.url))

test('An ICC profile must match its role, size and tag directory',()=>{
  assert.equal(validateProfile(srgb,true),'RGB')
  assert.throws(()=>validateProfile(srgb),/printer/)
  assert.throws(()=>validateProfile(srgb.slice(0,-1),true),/incomplete/)
  const bad=srgb.slice()
  new DataView(bad.buffer).setUint32(136,bad.length+1)
  assert.throws(()=>validateProfile(bad,true),/truncated/)
  assert.throws(()=>validateProfile(new Uint8Array()),/incomplete/)
})

test('Little CMS runs locally in WebAssembly on an RGB display profile',async()=>{
  const rgb=Uint8Array.of(1,1,1,64,64,64,128,128,128,255,255,255)
  const result=await buildProof(wasm,srgb,{monitor:true},rgb)
  assert.equal(result.length,16)
  for(let i=0;i<4;i++){
    assert.equal(result[i*4+3],0)
    for(let j=0;j<3;j++) assert.ok(Math.abs(result[i*4+j]-rgb[i*3+j])<=1)
  }
})

test('Proof texture byte knots invert to exact indices including near 128',()=>{
  const data=proofGrid()
  assert.equal(data.byteLength,65**3*3)
  for(let i=0;i<65;i++){
    const code=data[3*i]
    const index=(code+Math.min(1,Math.max(0,(code-128)/3)))/4
    assert.equal(index,i)
    assert.equal(data[3*i*65+1],code)
    assert.equal(data[3*i*65*65+2],code)
  }
})
