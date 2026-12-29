import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sceneMap} from '../lib/compose/scene.js'
import {readFile} from 'node:fs/promises'
import {reconstructionEngine} from '../engine/reconstruct.js'
import {guideTexture} from '../lib/compose/guided-fill.js'
import {donors} from '../lib/compose/texture-fill.js'

const engine=await reconstructionEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

function logits(label){
  const out=new Float32Array(16*16*4)
  for(let i=0;i<256;i++)out[4*i+label]=1000
  return out
}

test('Semantic context maps crop centers, not the stretched short side',()=>{
  const raw=logits(1)
  const {row,col,affinity,labels,prob}=sceneMap(raw,{x:0,y:-16,size:64},64,32)
  assert.deepEqual([row[0],row.at(-1),col[0],col.at(-1)],[64,176,0,15])
  assert.ok(labels.every(x=>x===1))
  assert.deepEqual([...prob.subarray(0,4)],[0,1,0,0])
  assert.deepEqual([...affinity.subarray(0,4)],[3,1,3,3])
  const uniform=sceneMap(raw.fill(-500),{x:-16,y:0,size:64},32,64)
  assert.deepEqual([uniform.col[0],uniform.col.at(-1)],[4,11])
  assert.ok(uniform.affinity.every(x=>x===1))
  assert.ok(uniform.labels.every(x=>x===4))
  assert.throws(()=>sceneMap(raw.subarray(4),{},64,64),/context/)
})

function anchored(Type,label,first=80){
  const w=84,unit=Type===Uint16Array?257:1
  const rgba=new Type(4*w*w),mask=new Uint8Array(w*w)
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    mask[i]=x>=7&&x<77&&y>=7&&y<77&&x!==12?1:0
    const value=mask[i]?(x<12?first:80):x===12?12:220
    rgba.fill(value*unit,4*i,4*i+3)
    rgba[i*4+3]=unit*255
  }
  const previous=rgba.slice()
  const scene=sceneMap(logits(label),{x:0,y:0,size:w},w,w)
  const box={width:w,height:w,left:26,top:21,x:20,y:15,w:72,h:72}
  const confidence=new Uint8Array(box.w*box.h)
  const patches=engine.patches(rgba,mask,3,donors(w,w,mask,3,box),scene,box,3,confidence)
  patches.finish(engine.geometry)
  for(let i=0;i<rgba.length;i++)if(i%4===3||!mask[i>>2])assert.equal(rgba[i],previous[i])
  return x=>rgba[4*(42*w+x)]/unit
}

for(const Type of [Uint8ClampedArray,Uint16Array]){
  test('Anchoring follows class confidence without crossing a one-pixel island in '+Type.name,()=>{
    const wall=anchored(Type,1),vehicle=anchored(Type,2),sky=anchored(Type,0)
    const changed=anchored(Type,1,244)
    assert.ok(wall(76)>sky(76))
    assert.equal(wall(76),vehicle(76))
    assert.equal(wall(42),80)
    assert.ok(wall(13)<80)
    assert.notEqual(wall(11),changed(11))
    for(let x=12;x<84;x++)assert.equal(wall(x),changed(x))
    if(Type===Uint16Array)assert.ok(wall(76)%1)
  })
}

test('Thin panoramas still use the intact boundary when a donor square cannot fit',()=>{
  const width=30,height=800,box={width,height,left:11,top:99,x:0,y:0,w:8,h:602}
  const rgba=new Uint8ClampedArray(4*width*height),mask=new Uint8Array(width*height)
  const scene=sceneMap(logits(1),{x:-385,y:0,size:800},width,height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=y*width+x
    if(x>=12&&x<18&&y>=100&&y<700)mask[p]=1
    rgba.fill(mask[p]?50:160,4*p,4*p+3)
    rgba[p*4+3]=255
  }
  assert.equal(donors(width,height,mask,16,box).pool.length,0)
  guideTexture(rgba,mask,box,3600,engine,scene)
  // The first masked row is outside the seven-line profile search.
  assert.ok(rgba[(100*width+14)*4]>90)
  assert.equal(rgba[(100*width+11)*4],160)
})
