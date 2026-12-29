import {decodeRaw,releaseRawFrame} from '../lib/raw.js'
import {autoRawDetail} from '../lib/raw-detail.js'
import {createRenderer} from '../render/index.js'
import {median} from './iso-check-align.js'
import {compareModes} from './iso-check-metrics.js'

const size=320

// Match brightness using the camera matrix before the display curve. Average
// each local block so one noisy sensor site cannot dominate a ratio.
function levels({sceneProxy:{width,height,raw16,scene}}) {
  const m=scene.matrix
  const y=[0,1,2].map(c=>(.2126*m[c]+.7152*m[c+3]+.0722*m[c+6])/65535)
  const values=[]
  for(let j=0;j<48;j++)for(let i=0;i<64;i++) {
    const x=Math.floor((i+.5)*width/64),z=Math.floor((j+.5)*height/48)
    let total=0
    for(let row=z-4;row<z+4;row++)for(let col=x-4;col<x+4;col++) {
      const k=(row*width+col)*4
      total+=y[0]*raw16[k]+y[1]*raw16[k+1]+y[2]*raw16[k+2]
    }
    values.push(total/64)
  }
  return values
}

export function exposureMatch(reference,high) {
  const ratios=[]
  for(let i=0;i<reference.length;i++) {
    const a=reference[i],b=high[i]
    if(a>.025&&a<.65&&b>.003&&b<.85)ratios.push(Math.log2(a/b))
  }
  if(ratios.length<64)throw Error('Too few midtone samples to match exposure.')
  const ev=median(ratios)
  if(Math.abs(ev)>5)throw Error('Exposure correction exceeds 5 EV.')
  return {ev,mad:median(ratios.map(v=>Math.abs(v-ev))),count:ratios.length}
}

function capture(renderer,gl,image,variants) {
  const {naturalWidth:w,naturalHeight:h}=image
  const outputs=variants.map(()=>[])
  for(let j=0;j<3;j++)for(let i=0;i<4;i++) {
    const x=Math.floor((i+.5)*w/4-size/2)
    const y=Math.floor((j+.5)*h/3-size/2)
    const viewport={x:x/w,y:y/h,w:size/w,h:size/h}
    for(const [k,s] of variants.entries()) {
      const region=renderer.draw(s,{viewport})
      const left=x-Math.round((region?.x||0)*w)
      const top=y-Math.round((region?.y||0)*h)
      if(left<0||top<0||left+size>gl.canvas.width||top+size>gl.canvas.height||
         (!region&&gl.canvas.width!==w))throw Error('Native zoom is unavailable.')
      const pixels=new Uint8Array(size*size*4)
      gl.readPixels(left,gl.canvas.height-top-size,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to read the native crop.')
      outputs[k].push(pixels)
    }
  }
  return outputs
}

const identity=image=>({model:image.scene.model,iso:image.scene.iso,width:image.naturalWidth,height:image.naturalHeight})
export async function measurePair(low,high,log=()=>{},signal) {
  const canvas=document.createElement('canvas')
  const renderer=await createRenderer(canvas)
  const gl=canvas.getContext('webgl2')
  let image
  try {
    renderer.display.set('srgb')
    log('Developing the reference…')
    image=await decodeRaw(low,'scene',{signal})
    const reference=identity(image)
    if(reference.width<4*size||reference.height<3*size)throw Error('Use camera files of at least 1280 × 960 pixels.')
    const lowValues=levels(image)
    renderer.setSource(image.sceneProxy,image)
    const [base]=capture(renderer,gl,image,[{}])
    releaseRawFrame(image)
    log('Developing the higher ISO file…')
    image=await decodeRaw(high,'scene',{signal})
    const sample=identity(image)
    if(reference.model!==sample.model||reference.width!==sample.width||reference.height!==sample.height)
      throw Error('Choose the same camera, framing and image dimensions.')
    if(reference.iso&&sample.iso&&reference.iso>=sample.iso)throw Error('Choose the lower ISO file first.')
    const match=exposureMatch(lowValues,levels(image))
    const exposure=match.ev
    const auto=autoRawDetail(renderer.engine,image)
    renderer.setSource(image.sceneProxy,image)
    const current={...auto,exposure}, previous={...current,signalDetail:false}
    const modes=capture(renderer,gl,image,[
      {exposure},{...previous,sharpen:0},previous,current,{...current,sharpen:0},
      {...current,aiDenoise:true},{...current,aiDenoise:true,sharpen:0},
    ])
    signal?.throwIfAborted()
    log('Registering and measuring native crops…')
    const result=compareModes(base,modes,size)
    return {reference,sample,match,auto,...result}
  } finally {
    renderer.dispose()
    releaseRawFrame(image)
  }
}
