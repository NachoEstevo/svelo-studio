import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneLabels,sceneScores,upsample,alignSky} from '../lib/landscape.js'
import {modesFor} from './mask-quality.js'
import {skyChanges,summarizeChanges} from './sky-quality.js'

test('Landscape labels normalize across 32 classes and use signed RGB input',()=>{
  const input=new Int8Array(512*512*3)
  const scores=new Int8Array(32*32*32)
  const pixels=new Uint8ClampedArray(512*512*4)
  pixels.set([0,127,255,190])
  const net={input:()=>input,infer:()=>scores}
  assert.equal(sceneScores(net,pixels)[0],1/32)
  assert.deepEqual(Array.from(input.slice(0,3)),[-128,-1,127])
  scores[22]=scores[27]=84
  assert.ok(sceneScores(net,pixels,[22,27])[0]>.999)
  assert.ok(sceneScores(net,pixels)[0]<.001)
  assert.throws(()=>sceneScores(net,pixels.slice(4)),/size/)
  assert.throws(()=>sceneScores({...net,infer:()=>scores.slice(32)},pixels),/size/)
  assert.deepEqual(modesFor('absent'),['water','vegetation'])
})

test('Building exteriors exclude walls, mountains and sky',()=>{
  const scores=new Int8Array(32*32*32)
  for(const [cell,label] of [1,2,17,3].entries())scores[cell*32+label]=100
  const net={input:()=>new Int8Array(512*512*3),infer:()=>scores}
  const input=new Uint8ClampedArray(512*512*4)
  const active=kind=>Array.from(sceneScores(net,input,sceneLabels[kind]).slice(0,4),Math.round)
  assert.deepEqual(active('buildings'),[0,1,0,0])
  assert.deepEqual(active('mountains'),[0,0,1,0])
  assert.deepEqual(active('sky'),[0,0,0,1])
})

test('A sky-shaped reflection stays outside the constrained region',()=>{
  const context=new Float32Array(32*32)
  context.fill(1,0,32*15)
  const layer=upsample(context)
  assert.equal(layer.length,256*256)
  assert.equal(layer[0],1)
  assert.equal(layer.at(-1),0)
  assert.ok(layer[120*256]>.4&&layer[120*256]<.5)
  const reflection=new Float32Array(layer.length).fill(1)
  const combined=alignSky(reflection,context)
  assert.equal(combined[4],1)
  assert.equal(combined.at(-4),0)
  const recovered=alignSky(new Float32Array(layer.length),context)
  assert.equal(recovered[4],1)
  assert.equal(recovered.at(-4),0)
})

test('Replacement impact omits void and separates missed photos from accepted pixels',()=>{
  const truth=Uint8Array.from([0,0,1,1,255])
  const before=new Uint8Array(20),after=before.slice()
  after.set([0,0,8,0,9,0,0,0,0,0,0,255,0,9,0,0,0,80,0,0])
  const effect=skyChanges(truth,before,after,5,1)
  assert.deepEqual(effect.counts,[2,2])
  assert.deepEqual(effect.changed,[1,1])
  const rows=[{...effect,group:'water',iou:.8},{group:'water',empty:true,iou:0},{iou:null,empty:true}]
  assert.match(summarizeChanges(rows),/1\/2 +50.00% +50.00%/)
  assert.match(summarizeChanges(rows),/No sky · 0\/1/)
  assert.throws(()=>skyChanges(truth,before,after,4,1),/Mismatched/)
})
