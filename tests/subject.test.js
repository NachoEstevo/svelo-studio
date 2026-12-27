import test from 'node:test'
import assert from 'node:assert/strict'
import {refineMask,selectSky} from '../lib/subject-refine.js'

function fixture() {
  const data=new Uint8ClampedArray(512*512*4)
  for(let y=0;y<512;y++) for(let x=0;x<512;x++) {
    const sky=y<205 && (x<230||x>282||y<110)
    data.set(sky?[104,156,224,255]:[35,46,39,255],4*(512*y+x))
  }
  return data
}

test('A top-edge sky selection follows the skyline and excludes the ridge',()=>{
  const mask=selectSky(fixture())
  assert.equal(mask[100*512+256],1)
  assert.equal(mask[160*512+256],0)
  assert.equal(mask[180*512+56],1)
  assert.equal(mask[390*512+56],0)
})

test('No plausible horizon produces a recoverable message instead of an empty mask',()=>{
  assert.throws(()=>selectSky(new Uint8Array(512*512*4)),/No clear sky/)
  assert.throws(()=>selectSky(new Uint8Array(512*512*4).fill(255)),/No clear sky/)
})

test('Guided mask upsampling preserves gray levels and respects transparent input',()=>{
  const low=fixture(),mask=new Float32Array(512*512).fill(.5)
  const high=new Uint8ClampedArray([110,160,220,0,110,160,220,255])
  const result=refineMask(low,mask,high,2,1)
  assert.deepEqual([...result.slice(0,4)],[0,0,0,255])
  assert.ok(Math.abs(result[4]-128)<=1)
  assert.equal(result[4],result[5])
  assert.equal(result[5],result[6])
})
