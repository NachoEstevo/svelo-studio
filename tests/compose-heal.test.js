import test from 'node:test'
import assert from 'node:assert/strict'
import {heal} from '../lib/compose/heal.js'

function scene(w,h,Type,color,selected) {
  const pixels=new Type(w*h*4),mask=new Uint8Array(w*h)
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p++){
    pixels.set([...color(x,y),255],4*p)
    if(selected(x,y))mask[p]=255
  }
  return {pixels,mask,apply(fill){
    const result=pixels.slice()
    for(let i=0;i<mask.length;i++)if(mask[i])result.fill(fill,4*i,4*i+3)
    heal(w,h,result,mask)
    return result
  }}
}

const circle=(x,y)=>(x-70)**2+(y-62)**2<17**2
test('Reconstructs a ramp at native precision across disjoint holes with tight margins',()=>{
  const {pixels,apply}=scene(140,124,Uint16Array,(x,y)=>[1200+x*101+y*19,43000-y*73,141+x*31],
    (x,y)=>y>=4&&y<120&&((x>=4&&x<60)||(x>=67&&x<136)))
  assert.deepEqual(apply(65535),pixels)
})

test('Preserves the phase of repeating detail superimposed on a gradient',()=>{
  const {pixels,apply}=scene(140,124,Uint8ClampedArray,(x,y)=>[x+10*(y%9),11*(x%12),y+((x+y)%3)*21],circle)
  assert.deepEqual(apply(255),pixels)
})

test('Follows a sharp diagonal edge through the hole',()=>{
  const {pixels,apply}=scene(140,124,Uint8ClampedArray,(x,y)=>x*2-y*3<-46?[11,74,242]:[214,89,14],circle)
  assert.deepEqual(apply(0),pixels)
})

test('Transfers irregular texture deterministically without reading selected RGB or changing alpha',()=>{
  let state=93
  const {pixels,mask,apply}=scene(140,124,Uint16Array,()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return [20000+(state%8000),40000+(state%1000),11000]
  },circle)
  const a=apply(65535),b=apply(0)
  assert.deepEqual(a,b)
  let energy=0,n=0
  for(let p=0;p<mask.length;p++){
    assert.equal(a[p*4+3],pixels[p*4+3])
    if(!mask[p]){
      for(let c=0;c<3;c++)assert.equal(a[4*p+c],pixels[4*p+c])
    }else{
      assert.equal(a[4*p+2],11000)
      energy+=(a[4*p]-a[4*p-4])**2
      n++
    }
  }
  assert.ok(Math.sqrt(energy/n)>2200)
})

test('Limits reconstruction error on a curved edge, curved stripes and crossing waves',()=>{
  for(const [signal,limit] of [
    [(x,y)=>y>.017*x*x?200:20,21],
    [(x,y)=>127+Math.sin((x+.02*y*y)/4)*80,4],
    [(x,y)=>127+Math.sin(x/10)*60+Math.sin(y/8)*60,23]
  ]){
    const {pixels,mask,apply}=scene(140,124,Uint8ClampedArray,(x,y)=>{
      const value=signal(x-70,y-62)
      return [value,value,value]
    },circle)
    const output=apply(0)
    assert.deepEqual(output,apply(255))
    let sum=0,count=0
    for(let i=0;i<mask.length;i++)if(mask[i]){
      sum+=Math.abs(output[i*4]-pixels[i*4])
      count++
    }
    assert.ok(sum/count<limit,`Mean absolute error ${sum/count} exceeded ${limit}`)
  }
})
