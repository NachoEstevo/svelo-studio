import {syncSmartText} from './smart-text.js'
import {createLayer,snapshot,isShown,samePath} from './document-layer.js'

export {createLayer,isShown,blendModes,maxLayers,textStyleDefaults} from './document-layer.js'
export {createHistory} from './document-history.js'
export {openComposition,removeComposition,hasComposition,compositionIds} from './storage.js'
export {packComposition,readComposition} from './archive.js'

export const activeLayer=doc=>doc.layers.find(layer=>layer.id===doc.activeId)
export const isLocked=layer=>!!layer?.locked

// A clipped layer and its base always travel as a pair. Inserting another
// image must never silently change which pixels are visible.
export function stackRange(layers,i){
  if(layers[i].clipTo)return [i-1,i]
  return [i,layers[i+1]?.clipTo?i+1:i]
}

export function clipping(doc){
  const {layers}=doc
  const i=layers.findIndex(l=>l.id===doc.activeId)
  const [first,last]=stackRange(layers,i)
  const linked=first!==last,below=layers[i-1]
  const allowed=linked||i>0&&layers[i].type!=='adjustment'&&below.type!=='adjustment'&&!below.clipTo&&samePath(layers[i],below)
  return {first,last,linked,allowed:!!allowed&&!layers[last].locked,
    fixed:layers[first].locked||layers[last].locked,anchor:linked&&first===i}
}

// A layer export uses the same canvas coordinates and original mask as the
// full stack. Never reveal a hidden image or detach a clipping mask.
export function isolateLayer(doc){
  if(doc.layers.length<2)return null
  const {first,last}=clipping(doc)
  const layers=doc.layers.slice(first,last+1)
  if(layers.length===doc.layers.length||
    layers.some(layer=>!isShown(layer)||layer.type==='adjustment'))return null
  return snapshot({...doc,layers})
}

// Keep the silhouette independent of its photo. A mask painted on the
// photograph itself needs manual alignment before it can be reused.
export function clippedPhoto(doc){
  const {linked,last}=clipping(doc)
  const layer=doc.layers[last]
  if(linked&&layer.type==='image'&&!layer.mask&&!layer.paint&&!layer.locked&&isShown(layer)&&isShown(doc.layers[last-1]))return layer
}

export function replaceClippedPhoto(doc,image){
  const layer=clippedPhoto(doc)
  if(!layer||image.type!=='image'||image.paint)return doc
  const {width,height,name,asset}=image
  const fill=l=>Math.max(doc.width/l.width,doc.height/l.height)
  const scale=Math.min(1024,Math.max(.001,layer.scale*fill(image)/fill(layer)))
  return selectLayer(updateLayer(doc,layer.id,{asset,name,width,height,scale,...(image.link||layer.link?{link:image.link??null}:{})}),layer.id)
}

export function toggleClip(doc){
  const {allowed,last,linked}=clipping(doc)
  if(!allowed)return doc
  return updateLayer(doc,doc.layers[last].id,{clipTo:linked?null:doc.layers[last-1].id})
}

function inFolder(layer,neighbor){
  if(!neighbor.folders&&!layer.folders)return layer
  const next={...layer}
  if(neighbor.folders)next.folders=neighbor.folders
  else delete next.folders
  return next
}

export function clipToNewBase(doc,base,background){
  const {first,linked,fixed}=clipping(doc)
  if(fixed||linked||doc.layers[first].type==='adjustment')return doc
  const layers=doc.layers.slice()
  layers.splice(first,1,inFolder(base,layers[first]),{...layers[first],clipTo:base.id})
  if(background)layers.splice(first,0,inFolder(background,layers[first]))
  return snapshot({...doc,layers,activeId:base.id})
}

export function createDocument(baseLayer) {
  const {width,height,id}=baseLayer
  return snapshot({width,height,layers:[baseLayer],activeId:id})
}

export function selectLayer(doc,id) {
  if(doc.activeId===id||!doc.layers.some(layer=>layer.id===id))return doc
  return Object.freeze({...doc,activeId:id})
}

export function convertSmartText(doc) {
  const layer=activeLayer(doc)
  if(layer.type!=='text'||layer.locked||layer.smartId)return doc
  const next={...layer,smartId:crypto.randomUUID()}
  return snapshot({...doc,layers:doc.layers.map(l=>l===layer?next:l)})
}

export function detachSmartText(doc) {
  const layer=activeLayer(doc)
  if(!layer.smartId||layer.locked)return doc
  const next={...layer}
  delete next.smartId
  return snapshot({...doc,layers:doc.layers.map(l=>l===layer?next:l)})
}

export function updateLayer(doc,id,patch) {
  const index=doc.layers.findIndex(layer=>layer.id===id)
  if(index<0)return doc
  const item=doc.layers[index]
  const changes={}
  for(const key of Object.keys(patch)){
    if(key==='id'||key==='type'||key==='smartId'||patch[key]===item[key])continue
    if(item.locked&&!['locked','visible','name'].includes(key))continue
    if(item.type==='adjustment'&&!['locked','visible','name','mask','opacity','brightness','contrast','saturation'].includes(key))continue
    if(key==='style'&&patch.style&&typeof patch.style==='object'&&!Array.isArray(patch.style)){
      changes.style={...item.style,...patch.style}
    }else changes[key]=patch[key]
  }
  if(!Object.keys(changes).length)return doc
  const layers=doc.layers.slice()
  layers[index]={...item,...changes}
  if(changes.asset)delete layers[index].repairOf
  if(item.smartId)syncSmartText(layers,item,changes)
  return snapshot({...doc,layers})
}

export function addLayer(doc,layer) {
  const layers=doc.layers.slice()
  layers.splice(clipping(doc).last+1,0,inFolder(layer,activeLayer(doc)))
  return snapshot({...doc,layers,activeId:layer.id})
}

export function addBackdrop(doc){
  const {first,linked}=clipping(doc)
  const layer=doc.layers[first]
  if(linked||layer.type!=='image'||!layer.mask||!layer.visible||layer.locked)return doc
  const layers=doc.layers.slice()
  const fill=createLayer('fill',{name:'Backdrop',width:doc.width,height:doc.height,color:'#dcc7ac'})
  layers.splice(first,0,inFolder(fill,layer))
  return snapshot({...doc,layers,activeId:fill.id})
}

export function duplicateLayer(doc,id) {
  const index=doc.layers.findIndex(l=>l.id===id)
  if(index<0)return doc
  const layers=doc.layers.slice()
  const [first,last]=stackRange(layers,index)
  const base=crypto.randomUUID()
  const copies=layers.slice(first,last+1).map((layer,i)=>createLayer(layer.type,{
    ...layer,id:i?crypto.randomUUID():base,name:layer.name.slice(0,251)+' copy',locked:false,...(i?{clipTo:base}:{})
  }))
  layers.splice(last+1,0,...copies)
  return snapshot({...doc,layers,activeId:copies[index-first].id})
}

export function removeLayer(doc,id) {
  const index=doc.layers.findIndex(l=>l.id===id)
  if(index<0||doc.layers.length===1||doc.layers[index].locked)return doc
  if(doc.layers[index+1]?.clipTo)return doc
  const layers=doc.layers.slice()
  layers.splice(index,1)
  const activeId=doc.activeId===id?(layers[index-1]||layers[0]).id:doc.activeId
  return snapshot({...doc,layers,activeId})
}

export function moveLayer(doc,id,index) {
  const layers=doc.layers.slice(),from=layers.findIndex(l=>l.id===id)
  if(from<0||layers[from].locked||!Number.isInteger(index))return doc
  const to=Math.min(layers.length-1,Math.max(0,index))
  const [a,b]=stackRange(layers,from)
  if(a<=to&&to<=b||layers[a].locked||layers[b].locked)return doc
  const [c,d]=stackRange(layers,to)
  const target=layers[to]
  const group=layers.splice(a,b-a+1).map(layer=>inFolder(layer,target))
  layers.splice(from>to?c:d+1-group.length,0,...group)
  return snapshot({...doc,layers})
}

export function resizeDocument(doc,width,height,anchorX=.5,anchorY=.5) {
  if(width===doc.width&&height===doc.height)return doc
  const clamp=v=>Math.min(1,Math.max(0,v))
  const dx=(width-doc.width)*clamp(anchorX),dy=(height-doc.height)*clamp(anchorY)
  const shift=item=>({...item,x:item.x+dx,y:item.y+dy})
  const layers=doc.layers.map(layer=>{
    const next=shift(layer)
    if(layer.folders)next.folders=layer.folders.map(f=>f.mask?{...f,mask:shift(f.mask)}:f)
    return next
  })
  return snapshot({...doc,width,height,layers})
}
