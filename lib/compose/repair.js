import {originalAsset} from './original.js'
import {samePath} from './document-layer.js'
import {maxLayers,selectLayer,addLayer,updateLayer,activeLayer,createLayer,clipping,isShown} from './document.js'

function photoReady(doc){
  const l=activeLayer(doc)
  return l.type==='image'&&!l.paint&&!l.locked&&isShown(l)&&!clipping(doc).linked&&
    l.blend==='source-over'&&l.opacity===1&&!l.blur&&l.asset.type!=='image/avif'
}

export const canRepair=doc=>photoReady(doc)&&!!activeLayer(doc).mask
export function canRetouch(doc){
  const l=activeLayer(doc)
  return !l.repairOf&&!l.mask&&doc.layers.length<maxLayers&&photoReady(doc)
}

export function placeRepair(doc,patch){
  if(!canRepair(doc))throw Error('Select a small object on an opaque, unlocked photo first.')
  return placeOverlay(doc,patch,'Repair',true)
}

export function placeStroke(doc,patch,name){
  if(!canRetouch(doc))throw Error('Choose an unlocked photo without a mask.')
  return placeOverlay(doc,patch,name,false)
}

function placeOverlay(doc,patch,name,selection){
  const layer=activeLayer(doc)
  const sx=layer.width/patch.frameWidth,sy=layer.height/patch.frameHeight
  const dx=((patch.x+patch.width/2)*sx-layer.width/2)*layer.scale*(layer.flipX?-1:1)
  const dy=((patch.y+patch.height/2)*sy-layer.height/2)*layer.scale*(layer.flipY?-1:1)
  const angle=layer.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const {brightness,contrast,saturation,scale,flipX,flipY,rotation}=layer
  const overlay=createLayer('image',{
    name,repairOf:layer.id,asset:patch.asset,width:patch.width*sx,height:patch.height*sy,
    x:layer.x+dx*c-dy*s,y:layer.y+dx*s+dy*c,scale,flipX,flipY,rotation,brightness,contrast,saturation
  })
  // New strokes must cover earlier ones, including after reopening. Never
  // cross a group or separate a clip pair to reach an older repair.
  let i=clipping(doc).last
  while(doc.layers[i+1]?.repairOf===layer.id&&samePath(layer,doc.layers[i+1]))i++
  const base=selection?updateLayer(doc,layer.id,{mask:null}):doc
  const next=addLayer(selectLayer(base,doc.layers[i].id),overlay)
  return selection?next:selectLayer(next,layer.id)
}

export async function removeObject(doc,signal){
  signal.throwIfAborted()
  if(!canRepair(doc))throw Error('Choose a photo at 100% opacity using Normal blend without blur.')
  const {asset,mask}=activeLayer(doc)
  return placeRepair(doc,await healPatch(asset,mask,signal))
}

// A Remove draft has its own mask. Never attach it to the document, even
// temporarily, or autosave and history could capture a cutout mid-edit.
export async function previewRemoval(doc,mask,margin,signal,fill='smooth',variation,protection){
  if(!canRetouch(doc))throw Error('Select an unlocked photo without a mask.')
  if(!mask||!Number.isInteger(margin)||margin<0||margin>32)throw Error('Check the selection and margin.')
  const patch=await healPatch(activeLayer(doc).asset,mask,signal,{
    margin,variation,protection,auto:fill==='auto',texture:fill==='texture',generate:fill==='generate'
  })
  return {doc:placeStroke(doc,patch,'Remove'),choice:patch.choice}
}

async function healPatch(input,mask,signal,options){
  const asset=await originalAsset(input,signal)
  signal.throwIfAborted()
  const worker=new Worker(new URL('../../render/compose/heal-worker.js',import.meta.url))
  let cancel
  try{
    const patch=await new Promise((resolve,reject)=>{
      cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=()=>reject(Error('Could not open the repair tool.'))
      worker.postMessage({asset,mask,options})
    })
    signal.throwIfAborted()
    return patch
  }finally{
    signal.removeEventListener('abort',cancel)
    worker.terminate()
  }
}
