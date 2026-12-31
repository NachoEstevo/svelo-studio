import test from 'node:test'
import assert from 'node:assert/strict'
import {validPatch} from '../lib/patch.js'
import {wireSignal} from '../lib/wire-signal.js'

const width=256,height=64
const mark={mode:'auto',wireDetail:true,path:[[.05,32.5/height],[.95,32.5/height]],radius:2000/height}

// A dark horizontal wire over two uniform fields. The two backgrounds
// separate an offset from a proportional loss of light under the wire.
function fixture(change=(value)=>value-10,level=x=>x<width/2?96:176) {
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const v=y===32?change(level(x)):level(x)
    data.set([v,v,v,255],4*(x+y*width))
  }
  return {width,height,data}
}

test('Wire estimates use sensor coordinates independently of trace direction and preview dimensions',()=>{
  const source=fixture(),signal=wireSignal(mark,source)
  assert.equal(signal[0],1)
  assert.ok(Math.abs(signal[1]-10/255)<1e-6)
  assert.equal(signal[2],0)
  assert.deepEqual(wireSignal({...mark,path:[...mark.path].reverse()},source),signal)
  const native={width:76,height:19,naturalWidth:width,naturalHeight:height,
    raw16:Uint16Array.from(source.data,v=>v*257)}
  assert.deepEqual(wireSignal(mark,native),signal)
  const transmission=wireSignal(mark,fixture(v=>.9*v))
  assert.ok(transmission[2]>.08 && transmission[2]<.12)
  assert.ok(Math.abs(transmission[1])<.015)
})

test('Scene-linear measurements use camera data and keep the signal in sensor units',()=>{
  const data=fixture().data
  const source={width,height,scene:{headroom:2},raw16:Uint16Array.from(data,(v,i)=>
    i%4===3?65535:Math.round(65535*(v/255)**2/2))}
  const signal=wireSignal(mark,source)
  assert.ok(Math.abs(signal[1]*Math.sqrt(2)-10/255)<.0002)
  assert.ok(validPatch({...mark,wireSignal:signal}))
})

test('A full-size X-Trans preview estimates only low contrast lines and never reads a reduced proxy',()=>{
  const source=delta=>({width:64,height:16,naturalWidth:width,naturalHeight:height,
    scene:{headroom:2,xtrans:true},rawPreview:true,
    raw16:Uint16Array.from(fixture(v=>v-delta,()=>96).data,(v,i)=>
      i%4===3?65535:Math.round(65535*(v/255)**2/2))})
  const faint=source(5),medium=source(10),opaque=source(15)
  const final=image=>wireSignal(mark,{...image,rawPreview:false})
  assert.deepEqual(wireSignal(mark,faint),final(faint))
  assert.ok(wireSignal(mark,medium)[0]<final(medium)[0])
  assert.ok(final(opaque))
  assert.equal(wireSignal(mark,opaque),undefined)
  assert.equal(wireSignal(mark,{...faint,raw16:new Uint16Array(64*16*4)}),undefined)
  assert.equal(wireSignal(mark,{...faint,scene:{headroom:2}}),undefined)
})

test('Ambiguous or unavailable samples leave the strip repair unchanged',()=>{
  const transparent=fixture()
  for(let i=3;i<transparent.data.length;i+=4)transparent.data[i]=0
  for(const source of [null,fixture(()=>5),fixture(v=>255-v),fixture(()=>249,()=>255),
    {width,height,raw16:new Uint16Array(0)},transparent,{...fixture(),rawPreview:true}]) {
    assert.equal(wireSignal(mark,source),undefined)
  }
  const image=fixture()
  for(const change of [{wireDetail:false},{wireDetail:undefined},{mode:'clone'},{mode:'heal'},
    {path:[[.5,.5]]},{path:[[.5,.5],[.5,.5]]},{path:[[.5,.5],[.51,.5]]},{path:[[0,.01],[1,.01]]}]) {
    assert.equal(wireSignal({...mark,...change},image),undefined)
  }
})

test('An opaque colored line with almost the same brightness as its background uses strip replacement',()=>{
  const image=fixture(v=>v,()=>120)
  for(let x=0;x<width;x++)image.data.set([225,50,115,255],4*(x+32*width))
  assert.equal(wireSignal(mark,image),undefined)
})

test('Light loss recipes have exactly three bounded numbers and only apply to automatic paths',()=>{
  const signal=[1,.05,.1]
  assert.equal(validPatch(mark),true)
  assert.equal(validPatch({...mark,wireSignal:signal}),true)
  for(const bad of [null,0,[],{},[1,.1],[1,0,.1,1],[NaN,0,.1],[0,Infinity,0],[1,0,'0'],
    [-.01,0,0],[1.01,0,0],[1,-.33,0],[1,.33,0],[1,0,-.01],[1,0,.23]]) {
    assert.equal(validPatch({...mark,wireSignal:bad}),false)
  }
  for(const change of [{mode:'heal'},{mode:'clone'},{wireDetail:false},{wireDetail:undefined},
    {path:[[.5,.5]]},{path:null}]) {
    assert.equal(validPatch({...mark,wireSignal:signal,...change}),false)
  }
  assert.equal(validPatch({wireSignal:signal}),false)
})

test('Subpixel profiles bound all four components and require an automatic path',()=>{
  const signal=[1,.1,.8,1.3]
  assert.ok(validPatch({...mark,wireSignal:signal}))
  for(const [i,value] of [[0,1.01],[1,-.01],[1,1.01],[2,.2],[2,1.01],[3,.45],[3,2.1],[3,'1'],[3,NaN],[4,0]]){
    const wireSignal=signal.slice()
    wireSignal[i]=value
    assert.equal(validPatch({...mark,wireSignal}),false)
  }
  for(const change of [{mode:'clone'},{path:[[0,0]]},{wireDetail:false}]){
    assert.equal(validPatch({...mark,wireSignal:signal,...change}),false)
  }
})
