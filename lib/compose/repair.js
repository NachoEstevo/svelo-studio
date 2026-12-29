import {originalAsset} from './original.js'
import {addLayer,updateLayer,activeLayer,createLayer,clipping,isShown} from './document.js'

export function canRepair(doc){
  const l=activeLayer(doc)
  return l.type==='image'&&!l.paint&&!l.locked&&!!l.mask&&isShown(l)&&!clipping(doc).linked&&
    l.blend==='source-over'&&l.opacity===1&&!l.blur&&l.asset.type!=='image/avif'
}

export function placeRepair(doc,patch){
  if(!canRepair(doc))throw Error('Select a small object on an opaque, unlocked photo first.')
  const layer=activeLayer(doc)
  const sx=layer.width/patch.frameWidth,sy=layer.height/patch.frameHeight
  const dx=((patch.x+patch.width/2)*sx-layer.width/2)*layer.scale*(layer.flipX?-1:1)
  const dy=((patch.y+patch.height/2)*sy-layer.height/2)*layer.scale*(layer.flipY?-1:1)
  const angle=layer.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const {brightness,contrast,saturation,scale,flipX,flipY,rotation}=layer
  const overlay=createLayer('image',{
    name:'Repair',asset:patch.asset,width:patch.width*sx,height:patch.height*sy,
    x:layer.x+dx*c-dy*s,y:layer.y+dx*s+dy*c,scale,flipX,flipY,rotation,brightness,contrast,saturation
  })
  return addLayer(updateLayer(doc,layer.id,{mask:null}),overlay)
}

export async function removeObject(doc,signal){
  signal.throwIfAborted()
  if(!canRepair(doc))throw Error('Choose a photo at 100% opacity using Normal blend without blur.')
  const {asset:input,mask}=activeLayer(doc)
  const asset=await originalAsset(input,signal)
  signal.throwIfAborted()
  const worker=new Worker(new URL('../../render/compose/heal-worker.js',import.meta.url),{type:'module'})
  let cancel
  try{
    const patch=await new Promise((resolve,reject)=>{
      cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=()=>reject(Error('Could not open the repair tool.'))
      worker.postMessage({asset,mask})
    })
    signal.throwIfAborted()
    return placeRepair(doc,patch)
  }finally{
    signal.removeEventListener('abort',cancel)
    worker.terminate()
  }
}
