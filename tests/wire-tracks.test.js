import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {tracks} from '../lib/wire-tracks.js'

const {instance}=await WebAssembly.instantiate(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const wasm=instance.exports
wasm.__wasm_call_ctors?.()
const width=704,height=392,n=width*height
const ptr=wasm.blood_alloc(8*n+4*width,16)>>>0
const rgba=new Uint8ClampedArray(wasm.memory.buffer,ptr,n*4)
const line=ptr+4*n,result=line+4*width
function scan(fn,vertical=false){
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=4*(y*width+x),v=fn(x,y)
    rgba.fill(v??0,k,k+3)
    rgba[k+3]=v===null?0:255
  }
  const size=3*n/4
  assert.equal(wasm.wire_ridges(ptr,n*4,width,height,vertical,line,width,result,size),1)
  return tracks(wasm,vertical?height:width,vertical?width:height,vertical,ptr,result)
}
test('wire detection rejects step edges, gaps in alpha, and isolated short marks',()=>{
  assert.equal(scan((x,y)=>y>65?255:60).length,0)
  assert.equal(scan((x,y)=>y===35?null:180).length,0)
  assert.equal(scan((x,y)=>x<width/4&&y===105?0:155).length,0)
  assert.equal(wasm.wire_ridges(ptr,n*4-1,width,height,false,line,width,result,n),0)
  assert.equal(wasm.wire_ridges(ptr,n*4,width,height,true,line,width,result,5),0)
})
test('tracks adjacent dark and light cables and a vertical span',()=>{
  const lines=scan((x,y)=>Math.abs(y-85)<=1?0:Math.abs(y-101)<=1?255:130)
  assert.equal(lines.length,2)
  for(const ref of [85.5,101.5])assert.ok(lines.some(({path})=>path.every(([,y])=>Math.abs(y*height-ref)<1)))
  const [wire]=scan((x,y)=>Math.abs(x-150)<=1&&Math.abs(y-225)>8?10:210,true)
  assert.ok(wire.path.every(([x])=>Math.abs(x*width-150.5)<1))
  assert.deepEqual([wire.path[0][1],wire.path.at(-1)[1]],[0,1])
})

function blend(light,tone,center,pixel,diameter){
  const fraction=Math.max(0,Math.min(1,diameter,.5*(1+diameter)-Math.abs(center-pixel)))
  return light+(tone-light)*fraction
}

test('an overhead cable can end at a support without extending across the frame',()=>{
  function partial(offset){
    return scan((x,y)=>x>=344&&x<=660?blend(218,33,offset-.4*(x-344),y,.94):218)
  }
  const marks=partial(133)
  assert.equal(marks.length,1)
  const {path}=marks[0]
  assert.ok(Math.abs(path[0][0]*width-344)<7)
  assert.ok(Math.abs(path.at(-1)[0]*width-660)<7)
  assert.ok(path.every(([x,y])=>Math.abs(y*height-.5-(133-.4*(x*width-.5-344)))<.55))
  // A similar short seam on the ground should not be proposed.
  assert.equal(partial(375).length,0)
})

test('keeps neighboring half-pixel wires separate through a crossing and interrupted banks',()=>{
  const position=x=>87.2+.13*x-.00011*x*x
  const cross=y=>217.8+.39*y
  function photo(x,y){
    let light=138+46*Math.sin(.034*x)+8*Math.cos(.041*y)
    if(x>310&&x<405)light=30+(x*37+y*79)%182
    light=blend(light,19,position(x),y,.62)
    light=blend(light,19,position(x)+3.6,y,1.05)
    return blend(light,28,cross(y),x,1.1)
  }
  const marks=scan(photo)
  assert.equal(marks.length,2)
  for(const offset of [0,3.6]){
    const line=marks.find(({path})=>path.every(([x,y])=>
      Math.abs(y*height-.5-position(x*width-.5)-offset)<.55))
    assert.ok(line)
    assert.deepEqual([line.path[0][0],line.path.at(-1)[0]],[0,1])
    assert.equal(line.signal.length,4)
    assert.ok(Math.abs(line.signal[1]-19/255)<.06)
  }
  const upright=scan(photo,true)
  assert.equal(upright.length,1)
  assert.ok(upright[0].path.every(([x,y])=>Math.abs(x*width-.5-cross(y*height-.5))<.55))
})

test('rejects mismatched dimensions and truncated Blood workspaces',()=>{
  const size=3*n/4,out=result+4*size
  assert.equal(wasm.wire_seeds(result,size-1,height,false,out,10),-1)
  assert.equal(wasm.wire_trace(result,size,height,0,80,.2,1,out,59),-1)
  assert.equal(wasm.wire_trace(result,size,height,width/4,80,.2,1,out,60),-1)
  assert.equal(wasm.wire_neighbors(result,size,height,80,.2,0,1,out,19),-1)
  assert.equal(wasm.wire_segment(ptr,4*n,result,size,height,false,0,80,.2,1,out,9),-1)
  assert.equal(wasm.wire_segment(ptr,4*n,result,size-1,height,false,0,80,.2,1,out,10),-1)
  assert.equal(wasm.wire_segment(ptr,4*n,result,size,height,false,width/4,80,.2,1,out,10),-1)
  assert.equal(wasm.wire_profile(ptr,4*n,height,false,0,width/4,80,.2,0,1,out,7),0)
  assert.equal(wasm.wire_profile(ptr,4*n,height,false,0,40,80,.2,0,1,out,6),0)
  assert.equal(wasm.wire_profile(ptr,4*n-1,height,false,0,40,80,.2,0,1,out,7),0)
})
