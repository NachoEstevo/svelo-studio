import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {lineScorer} from './compose-geometry-score.mjs'
import {streakScorer} from './compose-streak-score.mjs'

test('streaks compare directions separately and never wrap a row or bridge a gap',()=>{
  const width=8,data=new Uint8Array(4*width*width),alpha=data.slice().fill(255)
  const inside=Array.from({length:width*width},(_,p)=>4*p)
  const horizontal=data.slice()
  for(const i of inside){
    if((i>>2)%2)data.fill(120,i,i+3)
    if(Math.floor(i/(4*width))%2)horizontal.fill(120,i,i+3)
  }
  const score=streakScorer({width,data},alpha,inside)
  assert.deepEqual(score(data),{n:42,error:0})
  assert.deepEqual(score(horizontal),{n:42,error:120})
  for(const i of inside)if((i>>2)%width===4||Math.floor(i/(4*width))===4)alpha[i+3]=0
  assert.deepEqual(streakScorer({width,data},alpha,inside)(horizontal),{n:0,error:null})
})

const {instance}=await WebAssembly.instantiate(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const wasm=instance.exports
wasm.__wasm_call_ctors?.()

// Render through a pencil of straight lines. The rails have a 24 px pitch
// on the left probe. The right probe is 54 px away at a known scale.
const w=112,h=152,left=29,span=51,top=12,rows=128,center=76,pitch=24
const n=w*h,scratch=8*h,ptr=wasm.blood_alloc(9*n+8*scratch,16)>>>0
assert.ok(ptr)
function trace({deep=false,two=false,transpose=false,scale=1,shift=0,flat=false,split=false,noise=false,transparent=false}={}){
  const unit=deep?257:1,Type=deep?Uint16Array:Uint8Array
  const data=new Type(wasm.memory.buffer,ptr,4*n)
  const mask=new Uint8Array(wasm.memory.buffer,ptr+8*n,n)
  const strips=new Float32Array(wasm.memory.buffer,ptr+9*n,scratch)
  const lines=new Float32Array(wasm.memory.buffer,strips.byteOffset+strips.byteLength,scratch)
  strips.fill(0)
  lines.fill(0)
  const index=(x,y)=>transpose?x*h+y:y*w+x
  const truth=new Type(4*n)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=index(x,y),t=(x-left+2)/(span+3)
    const move=two?(y<center?-4:5):shift
    const u=center+(y-center-t*move)/(1+t*(scale-1))
    const value=flat?120:Math.cos(2*Math.PI*u/pitch)>0?216:36
    const hidden=x>=left&&x<left+span&&y>=top&&y<top+rows
    mask[i]=hidden&&!(split&&x===52)?1:0
    for(let c=0;c<3;c++){
      truth[4*i+c]=unit*(value+c*6)
      data[4*i+c]=mask[i]?unit*126:truth[4*i+c]
      if(noise&&mask[i]&&x<52)data[4*i+c]=unit*((x*y+43*c)%256)
    }
    data[4*i+3]=transparent?0:unit*((x*19+y*11)%256)
  }
  const before=data.slice(),originalMask=mask.slice()
  const status=wasm.trace_plane(ptr,deep?0:data.length,ptr,deep?data.length:0,mask.byteOffset,n,
    transpose?h:w,left,top,span,rows,transpose,strips.byteOffset,scratch,lines.byteOffset,scratch)
  assert.deepEqual(mask,originalMask)
  const rgb=[],right=[]
  let error=0,count=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=index(x,y)
    assert.equal(data[4*i+3],before[4*i+3])
    for(let c=0;c<3;c++){
      const k=4*i+c
      if(!mask[i])assert.equal(data[k],before[k])
      else{
        rgb.push(data[k])
        if(x>52)right.push(data[k])
        error+=Math.abs(data[k]-truth[k])/unit
        count++
      }
    }
  }
  return {status,fit:[lines[7],lines[15],lines[23]],second:[lines[31],lines[39]],rgb,right,error:error/count}
}
for(const deep of [false,true]){
  const depth=deep?'16-bit':'8-bit'
  test(depth+' two distinct families of rails support opposing slopes',()=>{
    const result=trace({deep,two:true})
    assert.equal(result.second[0],1)
    assert.deepEqual([result.fit[1],result.second[1]].sort((a,b)=>a-b),[-4,5])
    assert.ok(result.error<47)
    assert.deepEqual(trace({deep,two:true,transpose:true}),result)
  })
  test(depth+' parallel and sloping rails keep their spacing',()=>{
    for(const shift of [0,6,-6]){
      const result=trace({deep,shift})
      assert.ok(result.status>=4)
      assert.deepEqual(result.fit,[1,shift,pitch])
      assert.ok(result.error<35)
    }
  })
  test(depth+' converging rails recover a finite vanishing point in both orientations',()=>{
    const scale=.84
    const result=trace({deep,scale})
    const [a,b,repeat]=result.fit
    assert.ok(result.status>=4)
    assert.ok(Math.abs(scale-a)<.03)
    assert.ok(Math.abs(b/(1-a)-center)<6)
    assert.ok(Math.abs(repeat-pitch)<=1)
    assert.ok(result.error<35)
    assert.deepEqual(trace({deep,scale,transpose:true}),result)
    assert.deepEqual(trace({deep,scale,transparent:true}),result)
  })
  test(depth+' samples only the exterior when fitting a connected hole',()=>{
    const clean=trace({deep,scale:.84})
    const noisy=trace({deep,scale:.84,noise:true})
    assert.notDeepEqual(clean.rgb,noisy.rgb)
    assert.deepEqual(clean.fit,noisy.fit)
    assert.deepEqual(clean.right,noisy.right)
  })
  test(depth+' disconnected holes do not borrow pixels from each other',()=>{
    const clean=trace({deep,split:true})
    const noisy=trace({deep,split:true,noise:true})
    assert.deepEqual(clean.fit,noisy.fit)
    assert.deepEqual(clean.right,noisy.right)
    assert.ok(clean.rgb.every(x=>x===126*(deep?257:1)))
  })
  test(depth+' flat context leaves the existing fill untouched',()=>{
    const result=trace({deep,flat:true})
    assert.equal(result.status,0)
    assert.ok(result.rgb.every(x=>x===126*(deep?257:1)))
  })
}

test('Line error penalizes a break, displacement and reversed contrast, and skips flat holes',()=>{
  const width=48,height=48,inside=[],alpha=new Uint8Array(4*width*height)
  function render(value){
    const frame=new Uint8ClampedArray(alpha.length)
    for(let i=0;i<frame.length;i+=4){
      const x=i/4%width,y=Math.floor(i/(4*width))
      frame.fill(value(x,y),i,i+3)
    }
    return frame
  }
  for(let y=10;y<38;y++)for(let x=10;x<38;x++){
    const i=4*(y*width+x)
    inside.push(i)
    alpha[i+3]=255
  }
  const data=render((x,y)=>x>=y?160:40)
  const score=lineScorer({width,height,data},alpha,inside)
  const flat=render(()=>40)
  assert.ok(score(data).n>0)
  assert.equal(score(data).error,0)
  const broken=score(render((x,y)=>x>=y&&(y<18||y>28)?160:40))
  assert.ok(broken.error>0&&broken.error<120)
  assert.equal(score(render((x,y)=>x>=y+6?160:40)).error,120)
  assert.equal(score(render((x,y)=>x>=y?40:160)).error,240)
  assert.deepEqual(lineScorer({width,height,data:flat},alpha,inside)(flat),{n:0,reference:null,error:null})
})
