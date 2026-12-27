import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fitMatte} from '../engine/matte.js'
import {alignSky,refineSky} from '../lib/landscape.js'
import {checkSelection} from '../lib/subject-refine.js'

const edge=256
const total=edge*edge

test('A narrow sky needs 3% support before silhouette protection and 1.5% after it',()=>{
  const sky={kind:'sky',scene:true}
  const mask=new Uint8ClampedArray(1000*4).fill(127)
  mask.fill(128,0,15*4)
  assert.doesNotThrow(()=>checkSelection(mask,sky,30))
  assert.throws(()=>checkSelection(mask,sky,29),/No clear sky/)
  assert.throws(()=>checkSelection(mask,sky),/No clear sky/)
  assert.doesNotThrow(()=>checkSelection(mask,{kind:'water',scene:true}))
  mask[14*4]=127
  assert.throws(()=>checkSelection(mask,sky,30),/No clear sky/)
  assert.throws(()=>checkSelection(mask,{kind:'water',scene:true}),/No clear water/)
  assert.doesNotThrow(()=>checkSelection(mask,{kind:'subject'}))
  mask.fill(128,0,30*4)
  assert.doesNotThrow(()=>checkSelection(mask,sky))
})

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
  const {mask:matte}=refineSky(low,half,terms,pixels,width,height)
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
    const {mask:matte}=refineSky(low,half,terms,step(width,height,contrast),width,height)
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
  const {mask:matte}=refineSky(low,mask,await fitMatte(low,mask),pixels,1,3)
  assert.deepEqual([...matte],[0,0,0,255,64,64,64,255,128,128,128,255])
  const full=step(513,513,0)
  const {mask:corrected}=refineSky(low,half,await fitMatte(low,half),full,513,513)
  assert.equal(corrected.at(-4),255)
})

// Simulate a feature smaller than a model pixel. Both the classifier and
// its low-resolution guide see uninterrupted sky.
function unbrokenSky(width,height,light,paint) {
  const low=new Uint8ClampedArray(4*total).fill(light)
  const terms=new Float32Array(4*total)
  for(let i=3;i<terms.length;i+=4)terms[i]=1
  const pixels=new Uint8ClampedArray(4*width*height).fill(light)
  for(let p=3;p<pixels.length;p+=4)pixels[p]=255
  paint((x,y,v,a=255)=>pixels.set([v,v,v,a],4*(y*width+x)))
  const {mask,detected}=refineSky(low,new Float32Array(total).fill(1),terms,pixels,width,height)
  assert.ok(detected>=width*height-1)
  for(let p=0;p<mask.length;p+=4){
    assert.equal(mask[p],mask[p+1])
    assert.equal(mask[p],mask[p+2])
    assert.equal(mask[p+3],255)
  }
  return (x,y)=>mask[4*(y*width+x)]
}

test('Native silhouettes survive a flat sky fit without growing into their neighbors',()=>{
  const at=unbrokenSky(1536,60,200,put=>{
    for(let x=0;x<1536;x++)put(x,20,35)
    for(let i=0;i<3;i++){
      const x=38*i+37
      put(x-1,41,32)
      put(x,42,39)
      put(x+1,41,43)
      put(x,43,72)
    }
    put(1535,59,30)
    put(800,10,150,73)
  })
  for(const x of [0,48,795,1535]){
    assert.equal(at(x,19),255)
    assert.equal(at(x,20),0)
    assert.equal(at(x,21),255)
  }
  for(const x of [37,75,113]){
    assert.equal(at(x,42),0)
    assert.equal(at(x+1,41),0)
    assert.equal(at(x+1,42),255)
    assert.ok(at(x,43)>0&&at(x,43)<255)
  }
  assert.equal(at(1535,59),0)
  assert.equal(at(800,10),73)
})

test('Night lights, isolated highlights and low contrast do not punch holes in sky',()=>{
  const night=unbrokenSky(500,12,20,put=>{
    for(let x=223;x<230;x++)put(x,4,255)
  })
  assert.equal(night(226,5),255)
  const sky=unbrokenSky(500,12,95,put=>{
    for(let x=50;x<450;x++)for(let y=0;y<12;y++)put(x,y,60)
    put(252,4,250)
    put(253,4,250,0)
  })
  assert.equal(sky(252,5),255)
  assert.equal(sky(253,4),0)
  assert.equal(sky(50,2),255)
})

test('Sky brightness can span a dark canopy without cutting into a neighboring storm cloud',()=>{
  const at=unbrokenSky(800,64,235,put=>{
    for(let y=0;y<64;y++){
      for(let x=180;x<280;x++)put(x,y,18)
      for(let x=460;x<560;x++)put(x,y,85)
    }
    put(230,32,74)
    put(226,32,212)
  })
  // Keep a soft transition on the lighter needle, a clean interior and
  // an open sky hole four pixels away.
  assert.ok(at(230,32)>0&&at(230,32)<64)
  assert.equal(at(247,12),0)
  assert.equal(at(226,32),255)
  assert.equal(at(179,32),255)
  assert.equal(at(460,32),255)
  assert.equal(at(510,32),255)
})
