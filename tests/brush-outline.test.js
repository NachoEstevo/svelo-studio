import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {createEngine} from '../engine/index.js'
import {outlineStroke} from '../lib/compose/outline-stroke.js'

const {brushOutline}=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

function dot(radius,flat=false){
  const size=radius*2+9,center=(size-1)/2
  const photo=new Uint8ClampedArray(4*size*size),mask=photo.slice()
  const actual=new Set()
  for(let i=0;i<photo.length;i+=4){
    const distance=Math.hypot(i/4%size-center,Math.floor(i/4/size)-center)
    const inside=distance<=radius*.75
    if(inside)actual.add(i+3)
    photo.set(inside&&!flat?[160,20,12,255]:[8,85,71,255],i)
    if(distance<=radius)mask.set([255,255,255,255],i)
  }
  return {size,photo,mask,actual}
}

test('a single tap trims only painted background and preserves foreground on scratch reuse',()=>{
  for(const radius of [12,64,5,32,12]){
    const {size,photo,mask,actual}=dot(radius)
    const input=photo.slice(),before=mask.slice()
    const removed=brushOutline(photo,mask,size,radius)
    assert.deepEqual(photo,input)
    assert.ok(removed>0)
    let trimmed=0
    for(let i=0;i<mask.length;i++){
      if(actual.has(i))assert.equal(mask[i],255)
      if(mask[i]===before[i])continue
      assert.equal(i%4,3)
      assert.equal(mask[i],0)
      trimmed++
    }
    assert.equal(removed,trimmed)
  }
})

test('flat, transparent, tiny, empty and fully covered crops keep the original stroke',()=>{
  for(const kind of ['flat','transparent','tiny','empty','full']){
    const {size,photo,mask}=dot(64,kind==='flat')
    if(kind==='transparent')photo[3]=0
    if(kind==='empty'||kind==='full')mask.fill(kind==='empty'?0:255)
    const before=mask.slice()
    assert.equal(brushOutline(photo,mask,size,kind==='tiny'?2:64),0,kind)
    assert.deepEqual(mask,before)
  }
})

test('invalid dimensions fail before WASM and oversized gestures skip canvas reads',()=>{
  const {size,photo,mask}=dot(12)
  for(const width of [0,4,size-1,size+.5,513])assert.throws(()=>brushOutline(photo,mask,width,12),RangeError)
  for(const radius of [0,-2,NaN,Infinity,513])assert.throws(()=>brushOutline(photo,mask,size,radius),RangeError)
  assert.throws(()=>brushOutline(photo,mask.subarray(4),size,12),RangeError)
  assert.throws(()=>brushOutline(new Uint8Array(photo),mask,size,12),RangeError)
  assert.equal(outlineStroke({brushOutline},{},{width:4096,height:4096},
    {left:0,top:0,right:320,bottom:280},40),false)
})
