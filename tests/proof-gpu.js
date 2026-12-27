import {createRenderer} from '../render/index.js'
import {buildProof} from '../lib/proof.js'

// Left half of each row holds 17³ nodes. Right half holds independent,
// reproducible off-grid samples. The comparison reads WebGL directly,
// before any display profile managed by the browser or operating system.
function chart() {
  const width=17*17*2,height=17
  const raw16=new Uint16Array(width*height*4)
  const samples=new Uint16Array(width*height*3)
  let seed=32
  function code() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed>>>16
  }
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i=y*width+x
    const rgb=x<width/2?[x%17,Math.floor(x/17),y].map(n=>Math.round(n*65535/16)):[code(),code(),code()]
    samples.set(rgb,3*i)
    raw16.set([...rgb,65535],4*i)
  }
  return {width,height,raw16,samples,raster16:true}
}

function compare(gl,direct) {
  const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
  const pixels=new Uint8Array(width*height*4)
  gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
  if (gl.getError()) throw Error('WebGL readback failed.')
  let grid=0
  const errors=[]
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const from=4*(y*width+x),to=4*((height-1-y)*width+x)
    let diff=0
    for (let k=0;k<3;k++) diff=Math.max(diff,Math.abs(Math.round(direct[from+k]/257)-pixels[to+k]))
    if (x<width/2) grid=Math.max(grid,diff)
    else errors.push(diff)
  }
  errors.sort((a,b)=>a-b)
  return {grid,p99:errors[Math.ceil(.99*errors.length)-1],max:errors.at(-1)}
}

export async function compareProfiles(files,log) {
  const wasm=await WebAssembly.compile(await (await fetch('../assets/proof/lcms.wasm')).arrayBuffer())
  const canvas=document.createElement('canvas'),r=await createRenderer(canvas)
  const gl=canvas.getContext('webgl2')
  try {
    const image=chart()
    log('Each case compares 4,913 nodes and 4,913 other colors in 8-bit screen codes.')
    log('Table format · '+(gl.getExtension('EXT_texture_norm16')?'RGBA16':'RGBA16F'))
    for (const inputSpace of ['srgb','display-p3']) {
      r.display.set(inputSpace)
      if (r.display.space!==inputSpace) {
        log(inputSpace+' presentation unavailable on this browser.')
        continue
      }
      r.setSource({...image,p3:inputSpace==='display-p3',colorSpace:inputSpace})
      for (const file of files) {
        const bytes=new Uint8Array(await file.arrayBuffer())
        for (const intent of [0,1]) {
          const options={inputSpace,intent,bitDepth:16}
          const direct=await buildProof(wasm,bytes,options,image.samples)
          const table=await buildProof(wasm,bytes,options)
          r.draw({},{proof:{table,inputSpace}})
          const {grid,p99,max}=compare(gl,direct)
          log([file.name,inputSpace,intent?'relative':'perceptual','grid max '+grid,'off-grid P99 '+p99,'off-grid max '+max].join(' · '))
          if (grid>1) throw Error('An exact lattice node drifted by more than one display code.')
        }
      }
    }
  } finally { r.dispose() }
}
