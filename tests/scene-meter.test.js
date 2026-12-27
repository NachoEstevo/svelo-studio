import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'

const {sceneMeter,scenePlan,scenePeak} = await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

function proxy(width,height,value,scene={}) {
  const raw16 = new Uint16Array(width*height*4)
  for(let i=0;i<width*height;i++) {
    const color=value(i)
    for(let c=0;c<3;c++) raw16[4*i+c]=Math.round(65535*(color[c]??color))
    raw16[i*4+3]=65535
  }
  return {width,height,raw16,scene}
}

test('RAW auto seeks 18% gray in linear light and does not apply exposure twice',()=>{
  for(const [gray,expected] of [[0,0],[.0001,5],[.09,1],[.18,0],[.36,-1],[.72,-2]]) {
    const image=proxy(4,4,()=>gray)
    for(const exposure of [-5,-2.15,0,2.75,5]) {
      const result=sceneMeter(image,{exposure})
      assert.equal(result.exposure,expected)
      assert.equal(result.clipped,null)
      assert.ok(Math.abs(result.peak-gray*2**exposure)<.00026)
    }
  }
})

test('Sensor saturation remains distinct from pre-tone, post-exposure white',()=>{
  const scene={matrix:[2,0,0,0,2,0,0,0,2],clipLevels:[.4,1,.8]}
  const rgb=[[.4,.1,.1],[.15,.6,.3],[.1,.1,.8],[.05,.05,.05]]
  const image=proxy(4,1,i=>rgb[i],scene)
  const zero=sceneMeter(image)
  assert.equal(zero.clipped,.5)
  assert.equal(zero.aboveWhite,.5)
  const dim=sceneMeter(image,{exposure:-2.5})
  assert.equal(dim.clipped,.5)
  assert.equal(dim.aboveWhite,0)
  assert.equal(dim.exposure,zero.exposure)
  assert.ok(Math.abs(zero.peak*2**-2.5-dim.peak)<1e-6)
  const bright=sceneMeter(image,{exposure:3.5})
  assert.equal(bright.clipped,.5)
  assert.equal(bright.aboveWhite,1)
  image.scene.clipLevels=null
  assert.equal(sceneMeter(image).clipped,null)
})

test('Camera matrix, user balance and calibration drive the same peak as the renderer',()=>{
  const scene={matrix:[1.8,-.5,-.3,.04,1.16,-.2,-.45,0,1.45]}
  const image=proxy(8,8,()=>[.015,.37,.84],scene)
  const settings={exposure:.55,temperature:-58,tint:26,calibration:[[23,65],[-31,14],[29,-16]]}
  const m=scenePlan(settings,scene).balanced
  const [r,g,b]=image.raw16
  const peak=Math.max(...[0,1,2].map(i=>(r*m[i]+g*m[i+3]+b*m[i+6])/65535))
  const reading=sceneMeter(image,settings)
  assert.ok(Math.abs(reading.peak-peak)<1e-6)
  assert.equal(reading.aboveWhite,1)
  assert.equal(sceneMeter(image,{...settings,exposure:-4}).exposure,reading.exposure)
})

test('Auto ignores isolated glints but limits a broad highlight even with other light controls',()=>{
  const pin=proxy(100,100,i=>i===0?1:.045)
  assert.equal(sceneMeter(pin).exposure,2)
  const image=proxy(100,100,i=>i<100?.9:.045)
  const hard=sceneMeter(image,{rolloff:0})
  const soft=sceneMeter(image,{rolloff:50})
  assert.ok(hard.exposure<soft.exposure && soft.exposure<2)
  assert.equal(sceneMeter(image,{rolloff:0,exposure:hard.exposure}).aboveWhite,0)
  const bright={rolloff:0,whites:70,contrast:30}
  const limited=sceneMeter(image,bright)
  assert.ok(limited.exposure<hard.exposure)
  assert.ok(scenePeak(bright,limited.peak*2**limited.exposure)<.96)
  assert.ok(sceneMeter(image,{rolloff:0,highlights:-100}).exposure>hard.exposure)
})

test('Stratified sampling covers even and odd columns of a large repeated texture',()=>{
  const image=proxy(1024,512,i=>i%2?.75:.15,{clipLevels:[.7,1,1]})
  const values=sceneMeter(image,{exposure:1})
  assert.equal(values.aboveWhite,.5)
  assert.equal(values.clipped,.5)
  assert.deepEqual(sceneMeter(image,{exposure:1}),values)
  assert.throws(()=>sceneMeter({...image,width:1}),/preview/)
  assert.throws(()=>sceneMeter({width:0,height:0,raw16:new Uint16Array()}),/preview/)
})
