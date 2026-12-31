import {selectionPixels as pixels} from './selection-source.js'
import {subjectWindow,refineRemovalBox} from './subject-box.js'
import {sceneLabels} from './landscape.js'
import {parts} from './selection-model.js'

// Reuse one portrait or scene prediction for 30 seconds. Compare all actual
// network input bytes, even when an image element or a canvas is reused.
// Never cache the high-resolution guide, brush strokes or finished mask.
let prediction,expiry
function cachedPrediction(input) {
  if(!prediction||performance.now()>=prediction.until||prediction.guide.length!==input.length)return
  const {guide,logits}=prediction
  for(let i=0;i<input.length;i++)if(guide[i]!==input[i])return
  return logits
}
function remember(guide,logits) {
  prediction={guide,logits,until:performance.now()+30000}
  clearTimeout(expiry)
  expiry=setTimeout(()=>{prediction=null},30000)
}

// Each selection releases the neural network and its WASM heap.
export async function autoMask(source,kind,point,signal,skyContext,onUncertain) {
  const canvas=await autoMaskCanvas(source,kind,point,signal,skyContext,false,onUncertain)
  try {
    const url=canvas.toDataURL('image/png')
    if(!url.startsWith('data:image/png')) throw Error('Could not save this selection.')
    return url
  } finally {canvas.width=canvas.height=0}
}

// Compose consumes alpha directly. Develop stores an opaque gray PNG.
export async function autoMaskCanvas(source,kind,point,signal,skyContext,alpha=true,onUncertain,detailSource) {
  if(signal?.aborted) throw Error('Selection cancelled.')
  if(!source.width||!source.height) throw Error('Choose a photo to mask.')
  const worker=new Worker(new URL('./subject-worker.js',import.meta.url))
  const deadline=performance.now()+45000
  try{
    const predict=p=>predictMask(worker,source,kind,p,signal,skyContext,alpha,onUncertain,detailSource,deadline)
    const mask=await predict(point)
    if(alpha&&kind==='subject'&&point?.box&&point.removal&&!point.square){
      return await refineRemovalBox(mask,point,predict,signal)
    }
    return mask
  }finally{
    worker.terminate()
  }
}

async function predictMask(worker,source,kind,point,signal,skyContext,alpha,onUncertain,detailSource,deadline) {
  // Keep the preview inputs byte-identical for cached portrait and scene
  // predictions. Only the edge guide needs the original photo's pixels.
  let modelSource=source
  if(detailSource)source=detailSource
  const scale=detailSource?1:Math.min(1,1536/Math.max(source.width,source.height))
  const width=Math.max(1,Math.round(source.width*scale))
  const height=Math.max(1,Math.round(source.height*scale))
  const region=kind==='subject'&&point?.box?
    subjectWindow(point.box,width,height,point.square===true,point):null
  const {left,top,w,h,bounds}=region||{left:0,top:0,w:width,h:height}
  const canvas=document.createElement('canvas')
  if(region){
    canvas.width=w
    canvas.height=h
    const paint=canvas.getContext('2d')
    paint.imageSmoothingQuality='high'
    paint.drawImage(source,-left,-top,width,height)
    modelSource=source=canvas
    point=region.point
  }
  const edge=kind==='subject'||kind==='fastSky'?512:256
  const detail=pixels(source,w,h),low=pixels(modelSource,edge,edge)
  const scene=kind==='sky'&&skyContext?skyContext:
    Object.hasOwn(sceneLabels,kind)?pixels(modelSource,512,512):null
  if(region)canvas.width=canvas.height=0
  // A face click may need a second pass on a tighter crop, so keep its runner.
  const input=alpha&&Object.hasOwn(parts,kind)?low:scene
  const cached=input&&!(kind==='face'&&point)?cachedPrediction(input):null
  const guide=input&&!cached?input.slice():null
  const buffers=[detail.buffer,low.buffer]
  if(scene)buffers.push(scene.buffer)
  let timer,cancel
  try {
    const {mask:result,logits,uncertain}=await new Promise((resolve,reject)=>{
      const remaining=deadline-performance.now()
      const timeout=()=>reject(Error('Selection timed out. Try a smaller photo.'))
      if(remaining<=0)return timeout()
      timer=setTimeout(timeout,remaining)
      cancel=()=>reject(Error('Selection cancelled.'))
      signal?.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=()=>reject(Error('The local mask worker could not start.'))
      worker.postMessage({kind,point,w,h,detail,low,edge,scene,bounds,alpha,cached,keep:!!guide},buffers)
    })
    if(guide&&logits)remember(guide,logits)
    canvas.width=width
    canvas.height=height
    const paint=canvas.getContext('2d')
    if(region&&!alpha)paint.fillRect(0,0,width,height)
    paint.putImageData(new ImageData(result,w,h),left,top)
    if(uncertain)onUncertain?.()
    return canvas
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
  }
}
