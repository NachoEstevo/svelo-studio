import test from 'node:test'
import assert from 'node:assert/strict'
import {autoFill} from '../lib/compose/auto-fill.js'

function frame(width,height,max,level,alpha=()=>255){
  const pixels=max===255?new Uint8ClampedArray(width*height*4):new Uint16Array(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=level(x,y)*(max/255),p=4*(y*width+x)
    pixels[p]=pixels[p+1]=pixels[p+2]=v
    pixels[p+3]=alpha(x,y)*(max/255)
  }
  return {width,height,max,pixels}
}
const proxy=frame(60,50,255,()=>0,(x,y)=>x>=26&&x<34&&y>=20&&y<30?32:31)
const noise=(x,y)=>((x*3727+y*1789+x*y*353)%251)
for(const max of [255,65535]){
  test('Auto fill uses native gradients at '+max+' levels',()=>{
    const cases=[
      [()=>82,'smooth'],[(x,y)=>20+x,'smooth'],
      [noise,'texture'],[(x,y)=>100+((x+y)%2)*48,'texture'],
      [(x,y)=>y>50?205:45,'generate'],[(x,y)=>x>90?180:55,'generate'],
      [(x,y)=>x>y+40?220:20,'generate'],[(x,y)=>x===90?220:20,'generate'],
      [(x,y)=>((x>>3)+(y>>3))%2?60:180,'generate']
    ]
    for(const [level,expected] of cases){
      const photo=frame(180,100,max,level),old=photo.pixels.slice()
      const result=autoFill(photo,proxy,3)
      assert.equal(result.fill,expected,String(level))
      assert.ok(result.reason.endsWith('.'))
      assert.deepEqual(photo.pixels,old)
    }
  })
}

test('No read inside the selected proxy area, margin or distant background',()=>{
  const photo=frame(180,100,65535,noise)
  const original=proxy.pixels.slice()
  photo.pixels=new Proxy(photo.pixels,{get(data,index){
    const i=Number(index)>>2,x=i%180,y=Math.floor(i/180)
    const distance=Math.hypot(Math.max(78-x,x-101,0),Math.max(40-y,y-59,0))
    assert.ok(distance>6&&distance<=24,'Unexpected sample at '+x+','+y)
    return data[index]
  }})
  assert.equal(autoFill(photo,proxy,6).fill,'texture')
  assert.deepEqual(proxy.pixels,original)
})

test('Auto fill clips the neighborhood at image edges and preserves thin selections',()=>{
  const photo=frame(110,110,255,(x,y)=>y<55?40:180)
  for(const left of [0,219]){
    const mask=frame(220,220,255,()=>0,(x,y)=>x===left&&y===110?255:0)
    assert.equal(autoFill(photo,mask,0).fill,'generate')
  }
  const empty=frame(110,110,255,()=>0,()=>0)
  assert.throws(()=>autoFill(photo,empty,4),/Select/)
  assert.throws(()=>autoFill(photo,proxy,-1),/margin/)
  const full=frame(110,110,255,()=>0)
  assert.equal(autoFill(photo,full,32).fill,'smooth')
})

test('Equal luminance across a color boundary still reveals a continuous edge',()=>{
  const photo=frame(180,100,255,()=>0)
  for(let i=0;i<18000;i++)photo.pixels[4*i+(i%180<90?0:2)]=200
  assert.equal(autoFill(photo,proxy,3).fill,'generate')
})
