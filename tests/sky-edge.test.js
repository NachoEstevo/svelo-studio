import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fitMatte} from '../engine/matte.js'
import {alignSky,refineSky} from '../lib/landscape.js'

const edge=256
const total=edge*edge

function localEngine(t) {
  const url=new URL('../engine/color.wasm',import.meta.url)
  t.mock.method(globalThis,'fetch',async request=>{
    assert.equal(request.href,url.href)
    return new Response(await readFile(url))
  })
}

test('A small foreground silhouette survives a coarse all-sky prediction',()=>{
  const detail=new Float32Array(total).fill(.99)
  const context=new Float32Array(32*32).fill(1)
  for(let y=124;y<=132;y++)detail.fill(.001,y*edge+110,y*edge+145)
  for(let y=90;y<=166;y++)detail[y*edge+128]=.01
  const result=alignSky(detail,context)
  assert.equal(result[128*edge+114],0)
  assert.equal(result[90*edge+128],0)
  assert.equal(result[89*edge+128],1)
  assert.equal(result[128*edge+145],1)
  // A complete miss still allows context to restore the whole sky.
  assert.ok(alignSky(new Float32Array(total),context).every(v=>v===1))
})

test('A weak scene hint supports a small sky gap while a broad reflection stays excluded',()=>{
  const context=new Float32Array(32*32).fill(1)
  for(let y=12;y<20;y++)context.fill(.35,y*32+12,y*32+20)
  const detail=new Float32Array(total).fill(1)
  const middle=128*edge+128
  assert.ok(alignSky(detail.slice(),context)[middle]>.5)
  context.fill(0,32*12)
  const constrained=alignSky(detail,context)
  assert.equal(constrained[middle],0)
  assert.equal(constrained.at(-1),0)
})

function step(width,height,contrast,offset=0) {
  const rgba=new Uint8ClampedArray(width*height*4)
  for(let p=0;p<width*height;p++){
    const gray=20+(p%width>=width/2+offset?contrast:0)
    rgba[4*p]=rgba[4*p+1]=rgba[4*p+2]=gray
    rgba[4*p+3]=255
  }
  return rgba
}

const half=Float32Array.from({length:total},(_,i)=>+(i%edge>=edge/2))

test('The Blood RGB guide follows a sub-cell edge and a dark wire at native size',async t=>{
  localEngine(t)
  const low=step(edge,edge,160)
  const terms=await fitMatte(low,half)
  const width=1536,height=5
  const pixels=step(width,height,160,2)
  const wire=width/2+8
  pixels.fill(20,4*wire,4*wire+3)
  const matte=refineSky(low,half,terms,pixels,width,height)
  assert.equal(matte[4*(width/2+1)],0)
  assert.equal(matte[4*(width/2+2)],255)
  assert.equal(matte[4*wire],0)
  assert.equal(matte[4*(wire-1)],255)
  assert.equal(matte[4*(wire+1)],255)
})

test('A flat or low-contrast guide does not blur a sharp mask across the fit window',async t=>{
  localEngine(t)
  const width=1536,height=1
  for(const contrast of [0,2,4,8]){
    const low=step(edge,edge,contrast)
    const terms=await fitMatte(low,half)
    const matte=refineSky(low,half,terms,step(width,height,contrast),width,height)
    let transition=0
    for(let i=0;i<width;i++){
      const v=matte[i*4]
      if(v>25&&v<230)transition++
      if(i)assert.ok(v>=matte[i*4-4])
    }
    assert.ok(transition<=4)
    assert.equal(matte[0],0)
    assert.equal(matte.at(-4),255)
  }
})

test('Sky coverage respects alpha, gray values and the bottom right sample',async t=>{
  localEngine(t)
  const low=step(edge,edge,0)
  const mask=new Float32Array(total).fill(.5)
  const pixels=new Uint8ClampedArray([80,90,100,0,80,90,100,128,80,90,100,255])
  const matte=refineSky(low,mask,await fitMatte(low,mask),pixels,1,3)
  assert.deepEqual([...matte],[0,0,0,255,64,64,64,255,128,128,128,255])
  const full=step(513,513,0)
  const corrected=refineSky(low,half,await fitMatte(low,half),full,513,513)
  assert.equal(corrected.at(-4),255)
})
