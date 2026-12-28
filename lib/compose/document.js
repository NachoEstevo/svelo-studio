import {createLayer,snapshot} from './document-layer.js'

export {createLayer,blendModes,maxLayers,textStyleDefaults} from './document-layer.js'
export {createHistory} from './document-history.js'
export {openComposition,removeComposition,hasComposition,compositionIds} from './storage.js'
export {packComposition,readComposition} from './archive.js'

export const activeLayer=doc=>doc.layers.find(layer=>layer.id===doc.activeId)
export const isLocked=layer=>!!layer?.locked

export function createDocument(baseLayer) {
  const {width,height,id}=baseLayer
  return snapshot({width,height,layers:[baseLayer],activeId:id})
}

export function selectLayer(doc,id) {
  if(doc.activeId===id||!doc.layers.some(layer=>layer.id===id))return doc
  return Object.freeze({...doc,activeId:id})
}

export function updateLayer(doc,id,patch) {
  const index=doc.layers.findIndex(layer=>layer.id===id)
  if(index<0)return doc
  const item=doc.layers[index]
  const changes={}
  for(const key of Object.keys(patch)){
    if(key==='id'||key==='type'||patch[key]===item[key])continue
    if(item.locked&&!['locked','visible','name'].includes(key))continue
    if(item.type==='adjustment'&&!['locked','visible','name','opacity','brightness','contrast','saturation'].includes(key))continue
    if(key==='style'&&patch.style&&typeof patch.style==='object'&&!Array.isArray(patch.style)){
      changes.style={...item.style,...patch.style}
    }else changes[key]=patch[key]
  }
  if(!Object.keys(changes).length)return doc
  const layers=doc.layers.slice()
  layers[index]={...item,...changes}
  return snapshot({...doc,layers})
}

export function addLayer(doc,layer) {
  const layers=doc.layers.slice()
  layers.splice(layers.findIndex(l=>l.id===doc.activeId)+1,0,layer)
  return snapshot({...doc,layers,activeId:layer.id})
}

export function duplicateLayer(doc,id) {
  const layer=doc.layers.find(l=>l.id===id)
  if(!layer)return doc
  const copy=createLayer(layer.type,{
    ...layer,id:crypto.randomUUID(),name:layer.name.slice(0,251)+' copy',locked:false
  })
  return addLayer(selectLayer(doc,id),copy)
}

export function removeLayer(doc,id) {
  const index=doc.layers.findIndex(l=>l.id===id)
  if(index<0||doc.layers.length===1||doc.layers[index].locked)return doc
  const layers=doc.layers.slice()
  layers.splice(index,1)
  const activeId=doc.activeId===id?(layers[index-1]||layers[0]).id:doc.activeId
  return snapshot({...doc,layers,activeId})
}

export function moveLayer(doc,id,index) {
  const layers=doc.layers.slice(),from=layers.findIndex(l=>l.id===id)
  if(from<0||layers[from].locked||!Number.isInteger(index))return doc
  const to=Math.min(layers.length-1,Math.max(0,index))
  if(from===to)return doc
  layers.splice(to,0,layers.splice(from,1)[0])
  return snapshot({...doc,layers})
}

export function resizeDocument(doc,width,height,anchorX=.5,anchorY=.5) {
  if(width===doc.width&&height===doc.height)return doc
  const clamp=v=>Math.min(1,Math.max(0,v))
  const dx=(width-doc.width)*clamp(anchorX),dy=(height-doc.height)*clamp(anchorY)
  const layers=doc.layers.map(layer=>({...layer,x:layer.x+dx,y:layer.y+dy}))
  return snapshot({...doc,width,height,layers})
}
