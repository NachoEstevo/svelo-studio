import test from 'node:test'
import assert from 'node:assert/strict'
import {refineMask,selectSky} from '../lib/subject-refine.js'

import {pickFace,probabilities,subject} from '../lib/selection-model.js'
import {scoreSelection,summarize,modesFor} from './mask-quality.js'
import {autoMask} from '../lib/subject.js'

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

test('Portrait selections normalize logits before combining body and face',()=>{
  const logits=new Float32Array(256*256*6)
  logits.set([900,900,901,902,900,900])
  const p=k=>probabilities(logits,k)
  const skin=p('skin'),all=p('people')
  assert.ok(Math.abs(skin[0]-p('body')[0]-p('face')[0])<1e-6)
  assert.ok(all[0]>skin[0]&&all[0]<1)
  assert.ok(Math.abs(skin[1]-1/3)<1e-6)
  assert.throws(()=>p('eyes'),/Invalid portrait/)
})

test('A cheek click keeps a soft fringe without crossing a weak bridge',()=>{
  const all=new Float32Array(256*256)
  for(let y=60;y<80;y++)for(let x=10;x<70;x++){
    all[y*256+x]=x<30||x>=50?.99:.15
  }
  const single=pickFace(all,{x:18/256,y:64/256})
  assert.ok(single[65*256+24]>.9&&single[65*256+30]>.1)
  assert.equal(single[65*256+51],0)
  assert.ok(all[65*256+51]>.9)
  assert.throws(()=>pickFace(all,{x:.8,y:.8}),/cheek/)
})

test('A cancelled selection stops before any image read or model load',async()=>{
  await assert.rejects(autoMask(null,'sky',null,AbortSignal.abort()),/cancelled/)
})

test('Mask metrics exclude unlabeled pixels and distinguish one person from the group',()=>{
  const labels=Uint8Array.of(1,2,0,255)
  const rgba=Uint8Array.from(labels,v=>v===0?0:255)
  const image=Uint8Array.from({length:16},(_,i)=>rgba[i>>2])
  assert.equal(scoreSelection(labels,image,2,2).iou,.5)
  assert.equal(scoreSelection(labels,image,2,2,true).iou,1)
  assert.equal(scoreSelection(labels,null,2,2).iou,0)
  const negative=scoreSelection(new Uint8Array(4),image,2,2)
  assert.equal(negative.iou,null)
  assert.match(summarize([{...negative,ms:5}]),/No sky\s+1\s+100.00%/)
  assert.deepEqual(modesFor('people'),['people','subject'])
  assert.throws(()=>scoreSelection(labels,image,3,2),/dimensions/)
})

test('A weak subject prompt returns no candidate while a broken model still fails',()=>{
  const input=new Float32Array(512*512*4)
  const map=new Float32Array(512*512)
  const runner={input:()=>input,infer:()=>map}
  const low=new Uint8Array(input.length),point={x:.5,y:.5}
  const index=256*512+256
  map[index]=.34
  assert.equal(subject(runner,low,point),null)
  map[index]=.36
  assert.equal(subject(runner,low,point),map)
  assert.equal(input[index*4+3],1)
  runner.infer=()=>map.subarray(1)
  assert.throws(()=>subject(runner,low,point),/Invalid subject output/)
})
