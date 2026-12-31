import {matchWorkspace} from './match.js'

// Stage model input and projection in short bands. Only patch matching
// needs random access to the full native crop inside the worker.
const MAX_SIDE = 3000
const BANDS = 64
const PROJECT_ROWS = 16
const scratchBytes = Math.max(
  MAX_SIDE * (Math.ceil(MAX_SIDE / BANDS) + 3) * 9 + 512 * 512 / BANDS * 16,
  (256 * 256 + PROJECT_ROWS * MAX_SIDE) * 12
)

function checkView({x,y,size,edge}) {
  if (![x,y,size].every(Number.isSafeInteger) || size < 1 || size > MAX_SIDE ||
      ![64,128,256,512].includes(edge)) throw RangeError('Invalid reconstruction view.')
}

export async function reconstructionEngine(bytes) {
  if (!bytes) {
    const response = await fetch(new URL('./color.wasm',import.meta.url))
    if (!response.ok) throw Error('Unable to load the reconstruction engine.')
    bytes = await response.arrayBuffer()
  }
  const {instance} = await WebAssembly.instantiate(bytes)
  const wasm = instance.exports
  wasm.__wasm_call_ctors?.()
  const ptr = wasm.blood_alloc(scratchBytes,16) >>> 0
  if (!ptr) throw RangeError('Not enough memory for reconstruction.')
  let largeModel

  // Small repeating surfaces can be solved directly at camera precision.
  // Reuse the idle projection workspace and leave failed candidates untouched.
  function repeat(rgba,holes,box) {
    const {width,height,w,h}=box,x=box.left-box.x,y=box.top-box.y
    const deep=rgba instanceof Uint16Array
    if(w>160||h>160||!wasm.restore_repeat||rgba.byteLength+holes.byteLength>scratchBytes)return false
    if(!(holes instanceof Uint8Array)||rgba.length!==holes.length*4||holes.length!==width*height||
       (!deep&&!(rgba instanceof Uint8ClampedArray)&&!(rgba instanceof Uint8Array))||
       ![width,height,x,y,w,h].every(v=>Number.isSafeInteger(v)&&v>0)||x+w>=width||y+h>=height)return false
    const Pixels=deep?Uint16Array:Uint8Array
    const input=new Pixels(wasm.memory.buffer,ptr,rgba.length)
    input.set(rgba)
    const mask=ptr+rgba.byteLength
    new Uint8Array(wasm.memory.buffer,mask,holes.length).set(holes)
    const ok=wasm.restore_repeat(ptr,deep?0:rgba.length,ptr,deep?rgba.length:0,mask,holes.length,width,x,y,w,h)
    if(ok!==1)return false
    rgba.set(input)
    return true
  }

  function pack(rgba,holes,width,view) {
    checkView(view)
    const {x,y,size,edge} = view
    const deep = rgba instanceof Uint16Array
    if ((!deep && !(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) ||
        !(holes instanceof Uint8Array) || rgba.length !== holes.length * 4) {
      throw TypeError('Expected matching RGBA and mask buffers.')
    }
    const height = holes.length / width
    if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= MAX_SIDE) ||
        x >= width || y >= height || x+size <= 0 || y+size <= 0) {
      throw RangeError('Invalid reconstruction crop.')
    }

    const buffer = wasm.memory.buffer
    // Most inpainting crops fit in one transfer. Split larger crops into
    // power-of-two bands, reserving the same three source rows of context.
    let rows = edge
    const rowBytes = width * (deep ? 9 : 5)
    while (rows > edge / BANDS &&
      rows * edge * 16 + Math.min(height, Math.ceil(size * rows / edge) + 3) * rowBytes > scratchBytes) rows /= 2
    const tensor = new Float32Array(edge * edge * 4)
    const pixels = ptr + edge * rows * 16
    for (let row = 0; row < edge; row += rows) {
      // One context row on each side covers bilinear taps. For a fully
      // padded band, keep the nearest real row and extend it in Blood.
      const top = Math.min(height-1,Math.max(0,y + Math.floor(row*size/edge) - 1))
      const end = Math.max(1,Math.min(height,y + Math.ceil((row+rows)*size/edge) + 1))
      const start = top * width, stop = end * width
      const n = (stop-start)*4, mask = pixels + n*rgba.BYTES_PER_ELEMENT
      const Source = deep ? Uint16Array : Uint8Array
      new Source(buffer,pixels,n).set(rgba.subarray(4*start,4*stop))
      new Uint8Array(buffer,mask,stop-start).set(holes.subarray(start,stop))
      const count = edge * rows * 4
      if (!wasm.reconstruct_pack(pixels,deep ? 0 : n,pixels,deep ? n : 0,mask,stop-start,
          width,x,y-top,size,edge,row,ptr,count)) throw Error('Could not prepare reconstruction input.')
      tensor.set(new Float32Array(buffer,ptr,count),row*edge*4)
    }
    return tensor
  }

  function unpack(output,box,view) {
    checkView(view)
    const {size,edge} = view
    const {x,y,w,h} = box
    if (!(output instanceof Float32Array) || output.length !== edge * edge * 3) {
      throw TypeError('Invalid reconstruction result.')
    }
    if (![x,y,w,h].every(Number.isSafeInteger) || x < 0 || y < 0 || w < 1 || h < 1 ||
        x < view.x || y < view.y || x-view.x+w > size || y-view.y+h > size) {
      throw RangeError('Invalid reconstruction region.')
    }

    // Only 512² models need extra space beyond the shared scratch band.
    if (edge === 512 && !largeModel) {
      largeModel = wasm.blood_alloc(output.byteLength,16) >>> 0
      if (!largeModel) throw RangeError('Not enough memory for reconstruction.')
    }
    const buffer = wasm.memory.buffer
    const source = edge === 512 ? largeModel : ptr
    const target = edge === 512 ? ptr : ptr + output.byteLength
    new Float32Array(buffer,source,output.length).set(output)
    const rgb = new Float32Array(w*h*3)
    const rows = Math.floor((scratchBytes - (target - ptr)) / (12*w))
    for (let row = 0; row < h; row += rows) {
      const count = Math.min(rows,h-row)*w*3
      if (!wasm.reconstruct_project(source,output.length,edge,size,x-view.x,y-view.y+row,w,
          row === 0,target,count)) throw Error('Invalid reconstruction samples.')
      rgb.set(new Float32Array(buffer,target,count),row*w*3)
    }
    return rgb
  }
  // The projection scratch is free by the time the native patch is ready.
  // Reuse its first 64 bytes per row, with no extra image copy or allocation.
  function geometry({pixels,mask,length,deep,grid},box,{prob,variation}) {
    const {width,height,w,h}=box,x=box.left-box.x,y=box.top-box.y
    for(const transpose of [false,true]){
      const n=transpose?width:height
      if(n>MAX_SIDE)throw RangeError('Invalid geometry crop.')
      const status=wasm.trace_plane(pixels,deep?0:length,pixels,deep?length:0,mask,length/4,width,
        transpose?y:x,transpose?x:y,transpose?h:w,transpose?w:h,transpose,ptr,8*n,ptr+32*n,8*n)
      if(status<0)throw Error('Invalid reconstruction geometry.')
    }
    new Float32Array(wasm.memory.buffer,ptr,1024).set(prob)
    // Column links, cached boundaries and one native luma row share the
    // idle projection buffer. The last row is optional for older engines.
    const cache=ptr+4096+w*8,entries=13*(w+1)
    if(!wasm.anchor_surfaces(pixels,deep?0:length,pixels,deep?length:0,mask,length/4,width,
      x,y,w,h,grid,width+height,ptr,1024,ptr+4096,w*2,
      cache,entries,variation==='detail'?1.22:variation==='soft'?.48:1,cache+4*entries,w))throw Error('Invalid reconstruction surfaces.')
  }
  return {pack,unpack,repeat,geometry,...matchWorkspace(wasm,MAX_SIDE)}
}
