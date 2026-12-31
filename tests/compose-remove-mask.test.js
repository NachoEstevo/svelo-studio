import assert from 'node:assert/strict'
import test from 'node:test'
import {makeRepair,repair} from '../render/compose/heal-patch.js'
import {createPng16} from '../lib/png16.js'
import {decodePng16} from '../lib/png-input.js'

function frame(width,height,sample,max=255){
  const pixels=max===255?new Uint8ClampedArray(width*height*4):new Uint16Array(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.set(sample(x,y),4*(y*width+x))
  return {width,height,pixels,max}
}

function pixel(patch,x,y){
  const i=4*((y-patch.y)*patch.width+x-patch.x)
  return [...patch.pixels.subarray(i,i+4)]
}

test('Remove expands by native Euclidean distance and feathers outside the margin only',()=>{
  const points=[[91,102],[108,94],[102,107],[100,107]]
  const photo=frame(220,200,()=>[10,80,150,255])
  const mask=frame(220,200,(x,y)=>[0,0,0,points.some(([a,b])=>x===a&&y===b)?255:0])
  for(const margin of [0,5,32]){
    const patch=repair(photo,mask,{margin})
    assert.equal(patch.width,18+2*(margin+2))
    for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
      const d=Math.min(...points.map(([a,b])=>Math.hypot(x+patch.x-a,y+patch.y-b)))
      const i=4*(y*patch.width+x),alpha=patch.pixels[i+3]
      if(d<=margin)assert.equal(alpha,65535)
      if(d===margin+1)assert.equal(alpha,128*257)
      if(d>=margin+2)assert.equal(alpha,0)
      if(!alpha)assert.deepEqual([...patch.pixels.subarray(i,i+3)],[0,0,0])
    }
  }
})

test('Remove covers proxy cells, painted tips and contaminated edges without touching the input',()=>{
  const photo=frame(180,120,(x,y)=>x>=87&&x<=95&&y>=57&&y<=64?[255,0,0,255]:[13,64,101,255])
  const mask=frame(60,60,(x,y)=>[0,0,0,x===30&&y===30?32:31])
  const original=photo.pixels.slice()
  const patch=repair(photo,mask,{margin:5})
  for(const [x,y] of [[90,60],[92,61],[95,64],[87,57]]){
    assert.deepEqual(pixel(patch,x,y),[13*257,64*257,101*257,65535])
  }
  assert.equal(pixel(patch,98,60)[3],128*257)
  assert.equal(pixel(patch,99,60)[3],0)
  assert.deepEqual(photo.pixels,original)
  const fine=frame(360,240,(x,y)=>[0,0,0,x===180&&y===120?255:0])
  assert.equal(pixel(repair(photo,fine,{margin:0}),90,60)[3],65535)
})

test('Remove rejects invalid margins, empty selections, excessive area and unsafe borders',()=>{
  const photo=frame(160,120,()=>[10,80,150,255])
  const mask=select=>frame(160,120,(x,y)=>[0,0,0,select(x,y)?255:0])
  const spot=mask((x,y)=>x===7&&y===60)
  for(const margin of [NaN,-1,2.5,33,'1',null]){
    assert.throws(()=>repair(photo,spot,{margin}),/margin/)
  }
  assert.throws(()=>repair(photo,mask(()=>false),{margin:1}),/first/)
  assert.throws(()=>repair(photo,spot,{margin:4}),/edge/)
  assert.throws(()=>repair(photo,mask((x,y)=>Math.hypot(x-80,y-60)<32),{margin:6}),/smaller/)
})

test('Remove keeps three clean pixels on every side, including corners and proxy masks',()=>{
  const width=156,height=120,margin=3
  for(const right of [false,true])for(const bottom of [false,true]){
    const x0=right?width-27:7,y0=bottom?height-31:7
    const inside=(x,y)=>x>=x0&&x<x0+20&&y>=y0&&y<y0+24
    const mask=frame(width*2,height*2,(x,y)=>[0,0,0,inside(x>>1,y>>1)?255:0])
    const photo=frame(width,height,(x,y)=>[x,y,60+(x*y)%50,255])
    const a=repair(photo,mask,{margin})
    assert.equal(a.x,x0-5)
    assert.equal(a.y,y0-5)
    assert.equal(pixel(a,x0,y0)[3],65535)
    assert.equal(pixel(a,x0+19,y0+23)[3],65535)
    const changed={...photo,pixels:photo.pixels.slice()}
    for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
      const alpha=a.pixels[4*(y*a.width+x)+3]
      if(!x||!y||x===a.width-1||y===a.height-1)assert.equal(alpha,0)
      if(alpha)changed.pixels.set([255,0,255],4*((a.y+y)*width+a.x+x))
    }
    assert.deepEqual(repair(changed,mask,{margin}),a)
    const texture=repair(photo,mask,{margin,texture:true})
    assert.deepEqual(repair(changed,mask,{margin,texture:true}),texture)
    assert.throws(()=>repair(photo,mask,{margin:margin+1}),/edge/)
  }
})

test('makeRepair passes the requested margin through to a 16-bit P3 overlay',async()=>{
  async function encode({width,height,pixels}){
    const png=createPng16(width,height,'display-p3')
    await png.write({x:0,y:0,w:width,h:height},pixels)
    return png.finish()
  }
  const photo=frame(112,96,()=>[3533,17315,40999,65535],65535)
  const mask=frame(56,48,(x,y)=>[0,0,0,x===28&&y===24?65535:0],65535)
  const overlay=await makeRepair(await encode(photo),await encode(mask),{margin:7})
  const decoded=await decodePng16(new Uint8Array(await overlay.asset.arrayBuffer()))
  assert.equal(decoded.colorSpace,'display-p3')
  assert.equal(overlay.frameWidth,112)
  assert.equal(overlay.frameHeight,96)
  assert.equal(overlay.width,20)
  assert.deepEqual(decoded.raw16,repair(photo,mask,{margin:7}).pixels)
  assert.deepEqual(pixel({...overlay,pixels:decoded.raw16},56,48),[3533,17315,40999,65535])
})

test('Omitting margin preserves the original Heal footprint and three-pass feather',()=>{
  const photo=frame(128,96,()=>[120,110,100,255])
  const mask=frame(64,48,(x,y)=>[0,0,0,x===32&&y===24?255:0])
  const patch=repair(photo,mask)
  assert.deepEqual([patch.x,patch.y,patch.width,patch.height],[59,43,12,12])
  const row=Array.from({length:12},(_,i)=>pixel(patch,59+i,48)[3]/257)
  assert.deepEqual(row,[9,37,91,155,209,237,237,209,155,91,37,9])
  assert.deepEqual(repair(photo,mask,{}),patch)
  assert.equal(pixel(repair(photo,mask,{margin:0}),64,48)[3],65535)
})

test('Texture cannot sample a covered object and keeps the same footprint at both precisions',()=>{
  const width=307,height=262
  const covered=(x,y)=>Math.hypot(x-211,y-161)<24
  const mask=frame(width,height,(x,y)=>[0,0,0,covered(x,y)?255:0])
  for(const max of [255,65535]){
    const unit=max/255
    const make=color=>frame(width,height,(x,y)=>{
      const v=unit*(90+((x*x+17*y+y*x)%57))
      return covered(x,y)?[color,0,color,max]:[v,v+unit*12,v-unit*10,max]
    },max)
    const asset=make(max)
    const smooth=repair(asset,mask,{margin:4})
    const texture=repair(asset,mask,{margin:4,texture:true})
    assert.deepEqual(texture,repair(make(0),mask,{margin:4,texture:true}))
    assert.deepEqual(texture,repair(asset,mask,{margin:4,texture:true}))
    let different=0
    for(let i=0;i<smooth.pixels.length;i+=4){
      assert.equal(texture.pixels[i+3],smooth.pixels[i+3])
      if(!smooth.pixels[i+3])assert.deepEqual([...texture.pixels.subarray(i,i+3)],[0,0,0])
      if(smooth.pixels[i]!==texture.pixels[i])different++
    }
    assert.ok(different>500)
  }
})

test('Texture preserves exact 16-bit gradients',()=>{
  const spot=(x,y)=>Math.hypot(x-148,y-91)<26
  const photo=frame(246,190,(x,y)=>spot(x,y)?[60000,0,0,65535]:[1234+21*x,31249+7*y,37940+9*x+4*y,65535],65535)
  const mask=frame(246,190,(x,y)=>[0,0,0,spot(x,y)?255:0])
  const patch=repair(photo,mask,{margin:3,texture:true})
  assert.deepEqual(patch,repair(photo,mask,{margin:3}))
  assert.deepEqual(pixel(patch,148,91),[1234+21*148,31249+7*91,37940+9*148+4*91,65535])
})

test('Quick brush tiles and full masks project to identical native pixels and feather',()=>{
  for(const max of [255,65535]){
    const photo=frame(227,153,(x,y)=>[x*max/256,y*max/256,(x+y)%127,max],max)
    for(const [width,height] of [[227,153],[81,52],[380,310]]){
      const crop={x:Math.floor(width*.6),y:Math.floor(height*.36),width:13,height:11}
      const sample=(x,y)=>[55,55,55,(x+y)%5===0?31:x<2?32:255]
      const tile=frame(crop.width,crop.height,sample)
      const mask=frame(width,height,(x,y)=>{
        const u=x-crop.x,v=y-crop.y
        return u>=0&&v>=0&&u<crop.width&&v<crop.height?sample(u,v):[0,0,0,0]
      })
      const local={...tile,crop,width,height}
      for(const margin of [0,3,9]){
        const expected=repair(photo,mask,{margin})
        assert.deepEqual(repair(photo,local,{margin}),expected)
      }
    }
  }
})
