import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {reconstructionEngine} from '../engine/reconstruct.js'
import {patternFrame} from './compose-repeat-cases.mjs'

const {repeat}=await reconstructionEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const box={x:64,y:64,left:84,top:84,width:64,height:64,w:25,h:25}

function sample(kind,bits,pose=0){
  const {pixels,width}=patternFrame(kind,pose,bits)
  const data=new pixels.constructor(64*64*4)
  const holes=new Uint8Array(64*64)
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const p=(y*64+x),q=(y+64)*width+x+64
    data.set(pixels.subarray(4*q,4*q+4),4*p)
    if(Math.hypot(y-32,x-32)<11.8)holes[p]=1
  }
  return {data,holes}
}

function obstruct(data,holes,value){
  const next=data.slice()
  for(let p=0;p<holes.length;p++)if(holes[p])next.fill(value,4*p,4*p+3)
  return next
}

for(const bits of [8,16])test('repeated letters and slanted window panes recover native channels in '+bits+' bits',()=>{
  for(const [kind,pose] of [['sign',0],['windows',2],['roof',1]]){
    const {data,holes}=sample(kind,bits,pose)
    const a=obstruct(data,holes,0),b=obstruct(data,holes,bits===16?65535:255)
    const mask=holes.slice()
    assert.equal(repeat(a,holes,box),true,kind)
    assert.equal(repeat(b,holes,box),true,kind)
    assert.deepEqual(holes,mask)
    assert.deepEqual(a,b,'Only visible pixels can be donors')
    let error=0,count=0,low=0
    for(let i=0;i<data.length;i++){
      if(!holes[i>>2]||i%4===3)assert.equal(a[i],data[i])
      else{
        count++
        error+=Math.abs(a[i]-data[i])
        if(a[i]%257)low++
      }
    }
    assert.ok(error/count/(bits===16?257:1)<5,kind+' phase drift')
    if(bits===16)assert.ok(low>count*.95,'Native precision was lost')
  }
})

test('untouched islands never become part of a repair and invalid probes cannot modify the source',()=>{
  const {data,holes}=sample('roof',8)
  for(let y=24;y<40;y++)for(let x=30;x<34;x++)holes[y*64+x]=0
  const expected=obstruct(data,holes,93)
  assert.equal(repeat(expected,holes,box),true)
  for(let i=0;i<data.length;i++)if(!holes[i>>2])assert.equal(data[i],expected[i])
  const cases=[
    [holes,{...box,left:64}],[holes,{...box,h:161}],[holes,{...box,width:32}],
    [holes.subarray(1),box],[new Uint8Array(holes.length),box]
  ]
  holes[0]=1
  cases.push([holes,box])
  for(const [mask,bounds] of cases){
    const image=expected.slice()
    assert.equal(repeat(image,mask,bounds),false)
    assert.deepEqual(image,expected)
  }
})

test('flat surfaces, random texture and a non-repeating ramp stay on the regular path',()=>{
  const {data,holes}=sample('brick',8)
  let seed=31
  for(const mode of ['flat','noise','ramp']){
    for(let i=0;i<holes.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const color=mode==='noise'?seed>>>24:mode==='ramp'?2*(i%64)+Math.floor(i/64):101
      data.fill(color,i*4,i*4+3)
    }
    const expected=obstruct(data,holes,40),next=expected.slice()
    assert.equal(repeat(next,holes,box),false,mode)
    assert.deepEqual(next,expected)
  }
})
