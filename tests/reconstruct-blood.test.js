import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {reconstructionEngine} from '../engine/reconstruct.js'

const {pack,unpack} = await reconstructionEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const near = (a,b,tolerance=2e-6) => assert.ok(Math.abs(a-b) < tolerance,`${a} != ${b}`)
const pixel = (tensor,edge,x,y) => Array.from(tensor.subarray((y*edge+x)*4,(y*edge+x+1)*4))

test('NHWC preserves low camera bits, channel order and source offsets across calls',()=>{
  const view = {x:5,y:3,size:64,edge:64}
  const width = 72, n = width*67
  const holes = new Uint8Array(n)
  const data = new Uint16Array(n*4+6).subarray(6)
  const first = 3*width+5
  data.set([65535,255,32769,0],first*4)
  data.set([0,0,65535,65535],(66*width+68)*4)
  holes[first+1] = 1
  const result = pack(data,holes,width,view)
  assert.ok(result instanceof Float32Array)
  assert.equal(result.length,64*64*4)
  assert.deepEqual(pixel(result,64,63,63),[.5,-1,-1,1])
  assert.deepEqual(pixel(result,64,1,0),[-.5,0,0,0])
  assert.equal(result[0],.5)
  near(result[1],1)
  near(result[2],255*2/65535-1)
  near(result[3],32769*2/65535-1)
  for (const ArrayType of [Uint8ClampedArray,Uint8Array]) {
    const bytes = new ArrayType(n*4)
    bytes.set([0,255,0,255],first*4)
    assert.deepEqual(pixel(pack(bytes,holes,width,view),64,0,0),[.5,-1,1,-1])
  }
  near(result[1],1)
})

test('Fractional reduction covers both sides of a thin mask, including across bands',()=>{
  const size = 129, edge = 64, view = {x:0,y:0,size,edge}
  const rgba = new Uint8Array(size*size*4)
  const holes = new Uint8Array(size*size)
  for (let i=0;i<holes.length;i++) rgba[i*4] = i%size%2 ? 255 : 0
  // The first model pixel sees columns 0, 1 and 1/64 of column 2.
  near(pack(rgba,holes,size,view)[1],2*64/129-1)
  holes[2*size+2] = 1
  holes[holes.length-1] = 1
  const a = pack(rgba,holes,size,view)
  rgba.fill(255,(2*size+2)*4,(2*size+3)*4)
  assert.deepEqual(pack(rgba,holes,size,view),a)
  for (const [x,y] of [[0,0],[0,1],[1,0],[1,1],[63,63]]) {
    assert.deepEqual(pixel(a,edge,x,y),[-.5,0,0,0])
  }
  assert.equal(pixel(a,edge,2,1)[0],.5)
})

test('Bilinear enlargement clamps exterior padding and excludes every masked tap',()=>{
  const view = {x:-1,y:-1,size:4,edge:128}
  const rgba = Uint8Array.of(0,0,0,0, 255,0,0,0, 0,255,0,0, 255,255,255,0)
  const holes = new Uint8Array(4)
  const a = pack(rgba,holes,2,view)
  assert.deepEqual(pixel(a,128,0,0),[.5,-1,-1,-1])
  assert.deepEqual(pixel(a,128,127,127),[.5,1,1,1])
  const [,r,g,b] = pixel(a,128,64,63)
  near(r,1/32)
  near(g,-1/32)
  near(b,2*33*31/(64*64)-1)
  holes[3] = 1
  const masked = pack(rgba,holes,2,view)
  assert.deepEqual(pixel(masked,128,64,63),[-.5,0,0,0])
  assert.deepEqual(pixel(masked,128,127,127),[-.5,0,0,0])
  assert.equal(pixel(masked,128,47,63)[0],.5)
})

test('Projection uses native pixel centers and only returns the requested rectangle',()=>{
  const edge = 256
  const view = {x:-8,y:29,size:701,edge}
  const box = {x:44,y:200,w:23,h:170}
  const output = new Float32Array(edge*edge*3)
  for (let i=0;i<edge*edge;i++) {
    output[3*i] = (i%edge+.5)*2/edge-1
    output[3*i+1] = (Math.floor(i/edge)+.5)*2/edge-1
    output[3*i+2] = -8
  }
  const result = unpack(output,box,view)
  assert.ok(result instanceof Float32Array)
  assert.equal(result.length,box.w*box.h*3)
  for (let i=0;i<box.w*box.h;i++) {
    near(result[i*3],(box.x-view.x+i%box.w+.5)/view.size)
    near(result[i*3+1],(box.y-view.y+Math.floor(i/box.w)+.5)/view.size)
    assert.equal(result[i*3+2],0)
  }
  assert.equal(output[2],-8)
})

test('Small targets integrate the model area and survive a switch in resolution',()=>{
  const box = {x:13,y:4,w:1,h:1}
  for (const edge of [256,512,64,128]) {
    const output = new Float32Array(edge*edge*3).fill(1)
    output.fill(-1,0,output.length/4)
    const view = {x:13,y:4,size:1,edge}
    assert.deepEqual([...unpack(output,box,view)],[.75,.75,.75])
    const packed = pack(new Uint8Array(14*5*4),new Uint8Array(14*5),14,view)
    assert.deepEqual(pixel(packed,edge,0,0),[.5,-1,-1,-1])
  }
})

test('Reject invalid regions, malformed buffers and nonfinite model output before use',()=>{
  const view = {x:0,y:0,size:64,edge:64}
  const box = {x:0,y:0,w:1,h:1}
  const rgba = new Uint8Array(64*64*4), holes = new Uint8Array(64*64)
  const samples = new Float32Array(64*64*3)
  for (const invalid of [{x:64},{y:-64},{size:3001},{size:-1},{edge:65},{x:NaN},{y:0.1}]) {
    assert.throws(()=>pack(rgba,holes,64,{...view,...invalid}),RangeError)
  }
  for (const bad of [{x:-1},{y:-1},{w:0},{h:0},{x:1,w:64},{y:10,h:55},{w:1.5}]) {
    assert.throws(()=>unpack(samples,{...box,...bad},view),RangeError)
  }
  assert.throws(()=>pack(rgba,holes,65,view),RangeError)
  assert.throws(()=>pack(rgba,holes.subarray(1),64,view),TypeError)
  assert.throws(()=>pack(new Float32Array(rgba.length),holes,64,view),TypeError)
  assert.throws(()=>unpack(samples.subarray(1),box,view),TypeError)
  for (const value of [NaN,Infinity,-Infinity]) {
    samples[samples.length-1] = value
    assert.throws(()=>unpack(samples,box,view),/samples/)
  }
})

test('Maximal native width preserves edge padding, sample precision and thin repairs',()=>{
  const width = 3000
  const rgba = new Uint16Array(width*50*4).fill(32767)
  const holes = new Uint8Array(width*50)
  const view = {x:0,y:0,size:width,edge:64}
  holes[width*40+2906] = 1
  const tensor = pack(rgba,holes,width,view)
  assert.deepEqual(pixel(tensor,64,61,0),[-.5,0,0,0])
  assert.deepEqual(pixel(tensor,64,62,0),[-.5,0,0,0])
  near(pixel(tensor,64,61,63)[1],32767*2/65535-1)
  const model = new Float32Array(64*64*3)
  model[model.length-1] = 1
  const result = unpack(model,{x:0,y:2983,w:width,h:17},view)
  assert.equal(result[0],.5)
  assert.equal(result.at(-1),1)
})
