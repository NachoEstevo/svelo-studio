import {layerTree,validateSize} from '../../lib/compose/document-layer.js'
import {outputSize} from './output.js'

const blends=new Set(['source-over','multiply','screen','overlay','darken','lighten','color-dodge',
  'color-burn','hard-light','soft-light','difference','exclusion'])

function unsupported(entries){
  for(const {layer,children,clip} of entries){
    if(!children&&!['image','fill','adjustment'].includes(layer.type))return 'text layers'
    if(!blends.has(layer.blend??'source-over'))return layer.blend+' blending'
    if(layer.blur)return 'blur'
    if(layer.asset?.type==='image/avif')return 'AVIF layers'
    const reason=children?unsupported(children):clip?unsupported([clip]):''
    if(reason)return reason
  }
  return ''
}

export function deepLimit(doc,maxEdge=0){
  validateSize(doc.width,doc.height)
  if(!Number.isFinite(maxEdge)||maxEdge<0)return 'Choose a valid export size.'
  const {width,height}=outputSize(doc,maxEdge)
  if(width*height>64e6)return 'Choose a smaller long edge for a 16-bit PNG up to 64 MP.'
  if(typeof CompressionStream==='undefined'||typeof DecompressionStream==='undefined'){
    return 'This browser cannot export 16-bit PNG files.'
  }
  const reason=unsupported(layerTree(doc))
  return reason?'16-bit PNG does not support '+reason+'. Hide the affected layers or choose another format.':''
}

// Transfer immutable blobs, never the editor's scaled 8-bit preview. Terminating
// the worker also cancels an in-progress decode and frees all decoded originals.
export async function exportDeep(doc,{maxEdge=0,colorSpace='srgb',signal,onProgress}={}){
  signal?.throwIfAborted()
  const message=deepLimit(doc,maxEdge)
  if(message)throw Error(message)
  const worker=new Worker(new URL('./deep-worker.js',import.meta.url),{type:'module'})
  let abort
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      worker.onerror=()=>reject(Error('Could not render this 16-bit PNG. Check memory or hide unused layers.'))
      worker.onmessage=({data})=>{
        if(data.error)reject(Error(data.error))
        else if(data.blob)resolve(data.blob)
        else onProgress?.(data.progress)
      }
      worker.postMessage({doc,maxEdge,colorSpace})
    })
  }finally{
    signal?.removeEventListener('abort',abort)
    worker.terminate()
  }
}
