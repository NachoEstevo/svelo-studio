import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fitMatte} from '../engine/matte.js'
import {refineMask,uncertainPeople} from '../lib/subject-refine.js'

const rgba=levels=>Uint8ClampedArray.from(levels.flatMap(v=>[v,v,v,255]))
const red=bytes=>Array.from(bytes.filter((_,i)=>i%4===0))
const flat=v=>new Float32Array(4).fill(v)
const offsets=values=>Float32Array.from(values.flatMap(v=>[0,0,0,v]))

test('A hair boundary uses the local color fit on either side of a coarse matte cell',async t=>{
  const url=new URL('../engine/color.wasm',import.meta.url)
  t.mock.method(globalThis,'fetch',async request=>{
    assert.equal(request.href,url.href)
    return new Response(await readFile(url))
  })
  const edge=8
  const levels=Array.from({length:edge**2},(_,i)=>i%edge<4?38:214)
  const low=rgba(levels),map=Float32Array.from(levels,v=>v<100?.19:.81)
  const terms=await fitMatte(low,map)
  // One pale strand inside the dark region, one dark gap on the pale side.
  const guide=rgba(Array.from({length:32},(_,x)=>x===13||x>=16&&x!==18?214:38))
  const control=red(refineMask(low,map,guide.slice(),32,1,edge))
  const people=red(refineMask(low,map,guide.slice(),32,1,edge,terms,'people'))
  assert.ok(people[13]>control[13]&&people[18]<control[18])
  assert.equal(people[0],control[0])
  assert.equal(people[31],control[31])
})

test('Strong foreground and background stay unchanged even when the fit disagrees',()=>{
  const low=rgba([80,80,80,80])
  for(const v of [0,.04,.96,1]){
    const before=refineMask(low,flat(v),low.slice(),2,2,2)
    const after=refineMask(low,flat(v),low.slice(),2,2,2,offsets([1-v,1-v,1-v,1-v]),'people')
    assert.deepEqual(after,before)
    assert.deepEqual(refineMask(low,flat(v),low.slice(),2,2,2,undefined,'people'),before)
  }
})

test('Bilinear interpolation follows a smooth boundary and never multiplies alpha twice',()=>{
  const low=rgba([80,80,80,80])
  const guide=rgba(Array(9).fill(80))
  const terms=offsets([0,1,0,1])
  const levels=red(refineMask(low,flat(.5),guide.slice(),9,1,2,terms,'people'))
  assert.equal(levels[0],0)
  assert.equal(levels.at(-1),255)
  assert.equal(levels[4],128)
  assert.ok(levels[3]>0&&levels[3]<128&&levels[5]>128&&levels[5]<255)
  assert.deepEqual(levels,levels.toSorted((a,b)=>a-b))
  for(let i=3;i<guide.length;i+=4)guide[i]=100
  const translucent=red(refineMask(low,flat(.5),guide,9,1,2,terms,'people'))
  assert.equal(translucent[4],50)
  assert.equal(translucent.at(-1),100)
})

test('Uniform faint backgrounds skip only fits with a guaranteed output byte',()=>{
  const edge=8,w=43,h=17
  const low=rgba(Array.from({length:edge**2},(_,i)=>i*83%256))
  const guide=rgba(Array.from({length:w*h},(_,i)=>i*47%256))
  for(let i=1;i<guide.length;i+=4)guide[i]=0
  for(let i=3;i<guide.length;i+=32)guide[i]=127
  // For a zero green channel, a large green slope leaves the fit identical
  // but forces evaluation by expanding the worst-case RGB bound.
  for(const center of [.084,.092,.106,.129]){
    const map=Float32Array.from({length:edge**2},(_,i)=>center+.0002*(i%7-3))
    const terms=offsets(Array.from(map))
    const wide=terms.slice()
    for(let i=1;i<wide.length;i+=4)wide[i]=1
    const full=refineMask(low,map,guide.slice(),w,h,edge,wide,'people')
    assert.deepEqual(refineMask(low,map,guide.slice(),w,h,edge,terms,'people'),full)
  }
})

test('People advice distinguishes a weak core from a clean but small silhouette',()=>{
  for(const [peak,bg,warning] of [[.85,.08,true],[.97,.16,true],[.97,.12,false],[.99,.17,false]]){
    const map=new Float32Array(256*256).fill(bg)
    map.fill(peak,0,20)
    const original=map.slice()
    assert.equal(uncertainPeople(map),warning)
    assert.deepEqual(map,original)
  }
  assert.equal(uncertainPeople(flat(0)),false)
  assert.equal(uncertainPeople(flat(1)),false)
})
