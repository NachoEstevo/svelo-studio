import {tagOutput} from '../metadata.js'
import {validateSize} from '../../lib/compose/document-layer.js'
import {layerPainter,surface,visible} from './layers.js'
import {encodeBands} from './png.js'

function encode(canvas,type,quality){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(!blob||blob.type!==type)reject(Error('Could not encode this image size. Try a smaller long edge.'))
    else resolve(blob)
  },type,quality))
}

export function outputSize(doc,maxEdge){
  const ratio=Math.min(1,(maxEdge||Infinity)/Math.max(doc.width,doc.height))
  return {ratio,width:Math.max(1,Math.round(doc.width*ratio)),height:Math.max(1,Math.round(doc.height*ratio))}
}

export function outputLimit(type,width,height){
  if(type==='image/jpeg'&&width*height>64000000)return 'Above 64 megapixels, use PNG or a smaller long edge.'
  if(type==='image/png'&&width*height>12000000&&typeof CompressionStream==='undefined'){
    return 'This browser needs a smaller long edge for PNG export.'
  }
  return ''
}

export async function exportComposition(doc,sources,options){
  const {type='image/png',quality=.94,maxEdge=0,signal,onProgress,ppi=0,matte='#ffffff'}=options
  signal?.throwIfAborted()
  validateSize(doc.width,doc.height)
  if(!['image/png','image/jpeg'].includes(type))throw Error('Choose PNG or JPEG.')
  if(!Number.isFinite(maxEdge)||maxEdge<0||!Number.isFinite(quality)||quality<0||quality>1)throw Error('Invalid export size or quality.')
  if(type==='image/jpeg'&&!/^#[0-9a-f]{6}$/i.test(matte))throw Error('Choose a valid JPEG background.')
  const {width,height}=outputSize(doc,maxEdge)
  const limit=outputLimit(type,width,height)
  if(limit)throw Error(limit)
  const stream=type==='image/png'&&width*height>12000000
  const output=document.createElement('canvas'),painter=layerPainter()
  const layers=visible(doc,sources)
  async function render(y,h,read){
    signal?.throwIfAborted()
    const ctx=surface(output,width,h,read)
    const view={width,height,sx:width/doc.width,sy:height/doc.height,x:0,y}
    if(!signal)painter.draw(ctx,layers,view)
    else{
      // Let the browser dispatch Cancel before it enters the native encoder.
      // Avoid a timer for each inexpensive layer in a deep stack.
      let deadline=performance.now()+20
      for(let i=0;i<layers.length;i++){
        painter.draw(ctx,[layers[i]],view)
        if(performance.now()<deadline)continue
        if(!stream)onProgress?.(.8*(i+1)/layers.length)
        await new Promise(resolve=>setTimeout(resolve,0))
        signal.throwIfAborted()
        deadline=performance.now()+20
      }
    }
    return ctx
  }
  try{
    let blob
    if(stream)blob=await encodeBands(width,height,render,signal,onProgress)
    else{
      const ctx=await render(0,height,false)
      if(type==='image/jpeg'){
        // Flatten only after blend modes have been evaluated on transparent
        // pixels, so a matte never changes a blend result.
        ctx.globalCompositeOperation='destination-over'
        ctx.fillStyle=matte
        ctx.fillRect(0,0,width,height)
      }
      blob=await encode(output,type,quality)
      signal?.throwIfAborted()
      onProgress?.(1)
    }
    signal?.throwIfAborted()
    const result=await tagOutput(blob,ppi)
    signal?.throwIfAborted()
    return result
  }finally{
    output.width=0
    painter.dispose()
  }
}
