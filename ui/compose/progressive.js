import {createDocument,createLayer} from '../../lib/compose/document.js'
import {developLink} from '../../lib/compose/linked.js'
import {developingAsset,originalAsset} from '../../lib/compose/original.js'
import {assetSize} from '../../lib/compose/archive.js'
import {dimensions} from '../../render/geometry.js'
import {prepareMasks} from '../../render/brush.js'
import {developedAsset,release,seedSource} from './media.js'
import {notify} from '../shell.js'

// WebKit can decode a large PNG synchronously on the calling thread even
// though createImageBitmap returns a promise. Keep this off the UI thread.
async function decodeFrame(blob,{width,height},signal){
  signal.throwIfAborted()
  const worker=new Worker(new URL('../../render/raw-preview-worker.js',import.meta.url),{type:'module'})
  let stop
  try{
    return await new Promise(resolve=>{
      stop=()=>resolve(null)
      signal.addEventListener('abort',stop,{once:true})
      worker.onerror=worker.onmessageerror=stop
      worker.onmessage=({data})=>resolve(data)
      worker.postMessage({blob,width,height})
    })
  }finally{
    signal.removeEventListener('abort',stop)
    worker.terminate()
  }
}

// The frame is disposable. Geometry and all edits use the full pixel grid.
// A second decode may finish during a gesture or a mask prediction. Only
// replace the preview when it is still in use and the editor is idle.
async function refine(s,asset,frame,blob){
  if(s.signal.aborted||s.sources.get(asset)!==frame)return
  let image
  try{
    image=await decodeFrame(blob,frame,s.signal)
    if(!image)return
    while(!s.signal.aborted&&(s.dragging||s.busy))await new Promise(resolve=>setTimeout(resolve,100))
    if(s.signal.aborted||s.sources.get(asset)!==frame)return
    s.sources.set(asset,image)
    image=null
    release(frame)
    s.board.paint()
    s.stack()
  }catch{/* Keep the quick frame when resized bitmap decoding is unavailable. */}
  finally{release(image)}
}

export async function quickRaw(s,signal){
  const {ctx}=s,{photo}=ctx
  if(!ctx.composePreview||photo.data?.process!=='scene')return
  const {width,height}=dimensions(photo.width,photo.height,ctx.s)
  if(width*height<4e6)return
  const scale=Math.min(1,2560/Math.max(width,height))
  let frame
  try{
    await prepareMasks(ctx.s)
    frame=ctx.composePreview(ctx.s,Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)))
    if(!frame)return
    const bitmap=await createImageBitmap(frame)
    release(frame)
    frame=bitmap
  }catch{
    release(frame)
    signal.throwIfAborted()
    return
  }
  const asset=developingAsset(async lifetime=>{
    try{
      s.progress(0)
      const blob=await developedAsset(ctx,photo,lifetime,s.progress,true)
      const size=await assetSize(blob)
      if(size.width!==width||size.height!==height)throw Error('The RAW dimensions changed. Reopen Compose.')
      return blob
    }finally{s.progress(null)}
  },s.signal)
  const layer=createLayer('image',{asset,width,height,link:developLink(photo.id,ctx.s),
    name:photo.name.replace(/\.[^.]+$/,'').slice(0,256)||'Photo'})
  seedSource(s.sources,layer,frame)
  s.beginRaw=()=>requestAnimationFrame(()=>setTimeout(async()=>{
    if(s.signal.aborted)return
    try{await refine(s,asset,frame,await originalAsset(asset))}
    catch(error){if(!s.signal.aborted)notify(error.message,6000)}
  },35))
  return createDocument(layer)
}
