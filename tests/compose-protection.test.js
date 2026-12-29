import test from 'node:test'
import assert from 'node:assert/strict'
import {removeAlpha} from '../render/compose/remove-mask.js'

function matte(width,height,sites,max=255){
  const pixels=max===255?new Uint8ClampedArray(4*width*height):new Uint16Array(4*width*height)
  for(const [x,y,a=max] of sites)pixels[4*(x+y*width)+3]=a
  return {width,height,pixels,max}
}

test('Erase excludes selection remnants, the native margin and the outward feather',()=>{
  const mask=matte(21,21,[[9,10],[10,10,87]])
  const box={left:0,top:0,w:21,h:21,sx:1,sy:1,threshold:255/8}
  const single=matte(21,21,[[9,10]])
  for(const margin of [0,2,6]){
    const expected=removeAlpha(single,box,margin)
    const x=9+margin+1
    assert.equal(expected[210+x],128)
    const guard=matte(21,21,[[10,10],[x,10,8192],[x,11,8191],[9,9]],65535)
    const original=guard.pixels.slice()
    for(const i of [220,210+x,9+9*21])expected[i]=0
    assert.deepEqual(removeAlpha(mask,box,margin,guard),expected)
    assert.deepEqual(guard.pixels,original)
    assert.deepEqual(removeAlpha(single,box,margin,matte(21,21,[])),removeAlpha(single,box,margin))
  }
  assert.ok(!removeAlpha(mask,box,4,mask).some(Boolean))
})

test('Protection clips to the patch without wrapping neighboring rows, at proxy and full scales',()=>{
  for(const [sx,sy] of [[3.25,4.5],[1.1,1.6],[.5,.75]]){
    const box={left:7,top:8,w:14,h:17,sx,sy,threshold:255/8}
    const sites=[]
    for(let y=0;y<60;y++)for(let x=0;x<60;x++)if((x+3*y)%5===0)sites.push([x,y])
    const mask=matte(60,60,Array.from({length:3600},(_,i)=>[i%60,Math.floor(i/60)]))
    const guard=matte(60,60,sites)
    const alpha=removeAlpha(mask,box,3,guard)
    for(let i=0;i<alpha.length;i++){
      const x=box.left+i%box.w,y=box.top+Math.floor(i/box.w)
      const hit=sites.some(([a,b])=>a*sx<x+1&&(a+1)*sx>x&&b*sy<y+1&&(b+1)*sy>y)
      assert.equal(alpha[i],hit?0:255)
    }
  }
})

test('Incompatible or incomplete protection cannot silently weaken the guard',()=>{
  const mask=matte(5,5,[[2,2]])
  const box={left:0,top:0,w:5,h:5,sx:1,sy:1,threshold:255/8}
  for(const guard of [matte(4,5,[]),matte(5,6,[]),{...mask,max:0},{...mask,pixels:mask.pixels.slice(4)}]){
    assert.throws(()=>removeAlpha(mask,box,0,guard),/Protection/)
  }
})

test('The native repair limit scales with the source, including proxy selections',async()=>{
  const {removalLimit}=await import('../lib/compose/remove-limit.js')
  assert.equal(removalLimit({width:6000,height:4000}),500000)
  assert.equal(removalLimit({width:500,height:320}),32000)
})
