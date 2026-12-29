import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {exrHeader} from '../lib/exr.js'
import {linearRaw} from '../render/linear-raw.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-6,`${a} != ${b}`)
function gradient(width,height){
  const raw16=new Uint16Array(width*height*4)
  for(let i=0;i<width*height;i++)raw16.set([i%width,Math.floor(i/width),i%65536,65535],4*i)
  return {width,height,scene:{},raw16}
}

// Read the file without relying on the writer to describe the layout.
async function inspect(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer())
  const v=new DataView(bytes.buffer)
  const u=i=>v.getUint32(i,true)
  const f=i=>v.getFloat32(i,true)
  assert.equal(u(0),20000630)
  assert.equal(u(4),2)
  let i=8
  function name(){
    const start=i
    while(bytes[i])i++
    return new TextDecoder().decode(bytes.subarray(start,i++))
  }
  const attrs={}
  while(bytes[i]){
    const key=name()
    name()
    const size=u(i)
    attrs[key]=i+4
    i+=4+size
  }
  i++
  const w=u(attrs.dataWindow+8)+1,h=u(attrs.dataWindow+12)+1
  assert.equal(bytes[attrs.compression],0)
  assert.deepEqual([0,18,36].map(n=>String.fromCharCode(bytes[attrs.channels+n])),['B','G','R'])
  for(let y=0;y<h;y++){
    const pos=Number(v.getBigUint64(i+y*8,true))
    assert.equal(pos,i+8*h+(8+w*12)*y)
    assert.equal(u(pos),y)
    assert.equal(u(pos+4),w*12)
  }
  assert.equal(bytes.length,i+8*h+(8+w*12)*h)
  return {w,h,redX:f(attrs.chromaticities),pixel(x,y){
    const p=u(i+8*y)+8+4*x
    return [f(p+8*w),f(p+4*w),f(p)]
  }}
}

test('Blood and OpenEXR retain negative primaries and exposure above white',async()=>{
  const raw={width:2,height:1,scene:{matrix:[2,-.5,0,0,1,0,0,0,1]},
    raw16:Uint16Array.of(65535,0,0,65535,0,65535,0,65535)}
  const settings={exposure:2,contrast:50,highlights:-76,saturation:-100}
  const srgb=await inspect(await linearRaw(engine,raw,settings))
  near(srgb.redX,.64)
  near(srgb.pixel(0,0)[0],8)
  near(srgb.pixel(1,0)[0],-2)
  near(srgb.pixel(1,0)[1],4)
  const p3=await inspect(await linearRaw(engine,raw,settings,{colorSpace:'display-p3'}))
  near(p3.redX,.68)
  near(p3.pixel(0,0)[0],8*.822461969)
  near(p3.pixel(0,0)[1],8*.033194199)
})

test('Full scanlines match native samples across tile and band boundaries',async()=>{
  const raw=gradient(2075,203)
  const file=await inspect(await linearRaw(engine,raw,{}))
  for(const y of [0,95,96,191,192,202])for(const x of [0,1023,1024,2047,2048,2074]){
    file.pixel(x,y).forEach((sample,c)=>near(sample,raw.raw16[(y*raw.width+x)*4+c]/65535))
  }
})

test('Rotate, mirror, crop and straighten happen before the HDR handoff',async()=>{
  const raw=gradient(20,10)
  const turned=await inspect(await linearRaw(engine,raw,{rotation:90,flipX:true,crop:{x:.2,y:.25,w:.6,h:.5}}))
  assert.deepEqual([turned.w,turned.h],[6,10])
  const [x,y]=turned.pixel(0,0)
  near(x*65535,5)
  near(y*65535,2)
  const straight=await inspect(await linearRaw(engine,gradient(1031,197),{straighten:11}))
  const center=straight.pixel(515,98)
  near(center[0],515/65535)
  near(center[1],98/65535)
  const samples=[1022,1023,1024].map(x=>straight.pixel(x,120)[0])
  near(samples[2]-samples[1],samples[1]-samples[0])
})

test('Refuse proxies, invalid sizes and incomplete exports',async()=>{
  const raw=gradient(8,12)
  assert.throws(()=>exrHeader(8192,8192,'srgb'),/64 MP/)
  assert.throws(()=>exrHeader(1,1,'rec2020'),/primaries/)
  for(const bad of [{rawPreview:true},{scene:null},{raw16:raw.raw16.slice(1)}]){
    await assert.rejects(linearRaw(engine,{...raw,...bad},{}),/full scene/)
  }
  const controller=new AbortController()
  await assert.rejects(linearRaw(engine,raw,{},{
    signal:controller.signal,onProgress:()=>controller.abort()
  }),{name:'AbortError'})
})
