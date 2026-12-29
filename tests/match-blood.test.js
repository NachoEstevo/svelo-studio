import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {guideTexture} from '../lib/compose/guided-fill.js'
import {reconstructionEngine} from '../engine/reconstruct.js'
import {donors} from '../lib/compose/texture-fill.js'

const engine=await reconstructionEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

const {matcher}=engine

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

test('Scene cost uses the target cell and donor center, including hinted offsets',()=>{
  const w=240,h=192,r=12,center=96*w+120
  const mask=new Uint8Array(w*h),filled=mask.slice()
  for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++)mask[center+y*w+x]=1
  const candidates=donors(w,h,mask,r)
  const row=Int32Array.from({length:h},(_,y)=>16*Math.floor(16*y/h))
  const col=Int32Array.from({length:w},(_,x)=>Math.floor(16*x/w))
  const labels=new Uint8Array(256),affinity=new Float32Array(1024).fill(1)
  const scene={row,col,labels,affinity}
  const neighbors=new Set([70,-70])
  const cell=p=>row[Math.floor(p/w)]+col[p%w]
  labels[cell(center+70)]=3
  for(const Type of [Uint8ClampedArray,Uint16Array]){
    const rgba=new Type(4*w*h)
    const choose=map=>matcher(rgba,mask,w,r,filled,candidates,map)(center,neighbors)
    const original=choose()
    assert.equal(original.shift,70)
    assert.deepEqual(choose(scene),original)
    affinity[4*cell(center)+3]=2
    assert.equal(choose(scene).shift,-70)
    labels[cell(center+70)]=4
    assert.equal(choose(scene).shift,70)
    labels[cell(center+70)]=3
    assert.deepEqual(choose(),original)
    affinity.fill(1)
  }
})

test('Invalid class labels, lookup offsets and nonfinite affinities are rejected',()=>{
  const w=64,mask=new Uint8Array(w*w),pixels=new Uint8Array(4*w*w)
  const candidates=donors(w,w,mask,6)
  const scene={row:new Int32Array(w),col:new Int32Array(w),
    labels:new Uint8Array(256),affinity:new Float32Array(1024).fill(1)}
  const check=bad=>matcher(pixels,mask,w,6,mask,candidates,{...scene,...bad})
  for(const bad of [{row:scene.row.subarray(1)},{row:scene.row.slice().fill(1)},
    {col:scene.col.slice().fill(-1)},{labels:scene.labels.slice().fill(5)},
    {affinity:scene.affinity.slice().fill(NaN)},{affinity:scene.affinity.slice().fill(0)}]){
    assert.throws(()=>check(bad),/Invalid scene map/)
  }
})

test('A donor must fit the crop and exclude every mask pixel, including separate runs',()=>{
  const w=53,h=35,mask=new Uint8Array(w*h)
  const box={left:17,top:12,x:15,y:9,w:47,h:30}
  for(const [x,y] of [[2,3],[7,9],[11,9],[37,16],[48,32]])mask[y*w+x]=1
  for(const r of [1,6,12,20]){
    const {valid,pool}=donors(w,h,mask,r,box)
    const expected=[]
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let ok=x>r&&y>r&&x+r<w&&y+r<h
      if(ok)for(let j=y-r;j<=y+r;j++)for(let i=x-r;i<=x+r;i++){
        if(mask[j*w+i])ok=false
      }
      assert.equal(valid(y*w+x),ok)
      if(ok)expected.push(y*w+x)
    }
    assert.deepEqual(pool,expected)
  }
})

// Full-raster checksums from the previous scalar blend. Includes untouched
// pixels, a split mask, nonzero crop offsets and multiple overlapping donors.
for(const Type of [Uint8ClampedArray,Uint16Array])test(`Blood blend matches scalar pixels for ${Type.name}`,()=>{
  const w=127,h=96,deep=Type===Uint16Array,unit=deep?257:1
  const mask=new Uint8Array(w*h),rgba=new Type(w*h*4)
  const box={width:w,height:h,x:20,y:9,left:47,top:22,w:38,h:55}
  const row=Int32Array.from({length:h},(_,y)=>16*Math.floor(16*y/h))
  const col=Int32Array.from({length:w},(_,x)=>Math.floor(16*x/w))
  const labels=Uint8Array.from({length:256},(_,i)=>i%5)
  const affinity=Float32Array.from({length:1024},(_,i)=>1+(i%3)/4)
  const prob=Float32Array.from({length:1024},(_,i)=>(i%5+1)/15)
  let count=0
  for(let p=0;p<mask.length;p++){
    const x=p%w,y=Math.floor(p/w)
    rgba.set([((x*7+y)%240)*unit+p%unit,((x+5*y)%255)*unit,((x^y)%255)*unit,unit*255],p*4)
    if(((x-46)/18)**2+((y-40)/27)**2<1&&!(x>45&&x<50&&y>42)){
      mask[p]=1
      count++
    }
  }
  guideTexture(rgba,mask,box,count,{patches:engine.patches},{row,col,labels,affinity,prob})
  const expected=deep?'376bae2ec9356750476a8aeea1a32d1106187d10f612c2c1775cf84b6a7934d5':
    '8327a2159d4c0808a28beb56cc61e28f92c2a437addb2f81fa4affec20fc6feb'
  assert.equal(createHash('sha256').update(rgba).digest('hex'),expected)
})
