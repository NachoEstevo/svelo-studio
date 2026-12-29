import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {reconstructionEngine} from '../engine/reconstruct.js'
import {donors} from '../lib/compose/texture-fill.js'

const {matcher}=await reconstructionEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

// Golden matches from the original scalar search, including the LCG pool,
// phase search and three refinement passes. The low camera bits change the
// best donor at the clipped corner and after the first overlap.
for(const Type of [Uint8Array,Uint16Array,Uint8ClampedArray]){
  test(`Patch scores preserve donor and RGB bias for ${Type.name}`,()=>{
    const width=145,height=91,n=width*height,r=6
    const deep=Type===Uint16Array,unit=deep?257:1
    const rgba=new Type(n*4+12).subarray(12),mask=new Uint8Array(n),filled=new Uint8Array(n)
    for(let i=0;i<n;i++){
      const x=i%width,y=Math.floor(i/width)
      rgba[i*4]=(x*17+y*5)%256*unit+i%unit
      rgba[i*4+1]=(y*19+x*3)%256*unit
      rgba[i*4+2]=((x^y)*7)%256*unit
      if((x-72)**2+(y-45)**2<10**2)mask[i]=1
    }
    const candidates=donors(width,height,mask,r)
    const match=matcher(rgba,mask,width,r,filled,candidates)
    function check(p,shift,...bias){
      const result=match(p,[])
      assert.equal(result.shift,shift)
      assert.ok(candidates.valid(p+shift))
      for(let c=0;c<3;c++)assert.ok(Math.abs(result.bias[c]-bias[c])<1e-8)
    }
    const center=45*width+72
    if(deep){
      check(0,8613,-260.63,-2582.85,-5854.46)
      check(center,-16,49.3885714286,168.6759183673,3092.3918367347)
    }else{
      check(0,8614,-12.06,-12.06,-18.09)
      check(center,-16,-3.2816326531,.6563265306,12.0326530612)
    }
    const next=center+6
    for(let y=-6;y<=6;y++)for(let x=1;x<=6;x++){
      const p=next+y*width+x
      if(mask[p]){
        filled[p]=1
        rgba[p*4]=2*unit
      }
    }
    if(deep)check(next,-1333,38.0430701754,-172.19,-1165.4544210526)
    else check(next,-1332,-7.8225438596,-2.68,-9.2248421053)
  })
}

test('Hints keep their priority, exclude masked donors and clamp extreme bias',()=>{
  const w=240,r=12,center=120*w+120
  const mask=new Uint8Array(w*w),rgba=new Uint16Array(4*w*w)
  for(let i=0;i<mask.length;i++)rgba[4*i+1]=65535
  for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
    const p=center+y*w+x
    mask[p]=1
    rgba.set([65535,0,0,65535],4*p)
  }
  const candidates=donors(w,w,mask,r)
  const match=matcher(rgba,mask,w,r,new Uint8Array(mask.length),candidates)
  const expected={shift:70,bias:[28*257,-28*257,0]}
  for(let i=0;i<5;i++)assert.deepEqual(match(center,new Set([0,1,70,-70])),expected)
})

test('Empty searches, malformed buffers and stale workspaces cannot reuse an earlier match',()=>{
  const w=64,r=6,mask=new Uint8Array(w*w),filled=mask.slice()
  const rgba=new Uint8Array(mask.length*4)
  const candidates=donors(w,w,mask,r)
  const first=matcher(rgba,mask,w,r,filled,candidates)
  assert.ok(first(0,[]).bias)
  assert.throws(()=>first(mask.length,[]),RangeError)
  assert.throws(()=>matcher(rgba,mask,w+1,r,filled,candidates),RangeError)
  assert.throws(()=>matcher(rgba,mask,w,0,filled,candidates),RangeError)
  assert.throws(()=>matcher(rgba,mask,w,r,filled.subarray(1),candidates),TypeError)
  mask.fill(1)
  const empty=matcher(rgba,mask,w,r,filled,donors(w,w,mask,r))
  assert.deepEqual(empty(0,[1]),{})
  assert.throws(()=>first(0,[]),/Expired/)
})
