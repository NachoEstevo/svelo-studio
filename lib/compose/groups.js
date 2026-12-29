import {snapshot,check,maxLayers,maxDepth} from './document-layer.js'
import {stackRange} from './document.js'

function bounds(layers,index,depth){
  const folder=layers[index].folders?.[depth]
  if(!folder)return stackRange(layers,index)
  let low=index,high=index
  while(layers[low-1]?.folders?.[depth]?.id===folder.id)low--
  while(layers[high+1]?.folders?.[depth]?.id===folder.id)high++
  return [low,high]
}

// Endpoints can sit inside different subgroups. Wrap whole siblings at
// their nearest common parent, including any attached clipping masks.
export function groupRange(doc,from,to){
  const {layers}=doc
  const a=layers.findIndex(l=>l.id===from),b=layers.findIndex(l=>l.id===to)
  check(a>=0&&b>=0)
  let depth=0
  while(layers[a].folders?.[depth]&&layers[a].folders[depth].id===layers[b].folders?.[depth]?.id)depth++
  const low=bounds(layers,Math.min(a,b),depth)[0],high=bounds(layers,Math.max(a,b),depth)[1]
  const allowed=layers.slice(low,high+1).every(l=>(l.folders?.length||0)<maxDepth)
  return {low,high,depth,allowed}
}

export function groupLayers(doc,from,to,name){
  const {low,high,depth,allowed}=groupRange(doc,from,to)
  check(allowed,'Use at most four nested groups.')
  const folder=Object.freeze({id:crypto.randomUUID(),name,opacity:1,blend:'source-over',visible:true})
  const layers=doc.layers.map((layer,i)=>{
    if(i<low||i>high)return layer
    const folders=layer.folders?.slice()||[]
    folders.splice(depth,0,folder)
    return {...layer,folders}
  })
  return snapshot({...doc,layers,activeId:from})
}

export function groupInfo(doc,id){
  const {layers}=doc
  const index=layers.findIndex(l=>l.folders?.some(f=>f.id===id))
  check(index>=0)
  const depth=layers[index].folders.findIndex(f=>f.id===id)
  const [low,high]=bounds(layers,index,depth)
  const parent=layers[index].folders[depth-1]?.id
  const adjacent=i=>layers[i]&&layers[i].folders?.[depth-1]?.id===parent?bounds(layers,i,depth):null
  return {folder:layers[index].folders[depth],depth,low,high,up:adjacent(high+1),down:adjacent(low-1),
    canCopy:layers.length+high-low+1<=maxLayers}
}

export function editGroup(doc,id,patch){
  const {depth,low,high,folder}=groupInfo(doc,id)
  const updated=patch&&Object.freeze({...folder,...patch,id})
  const layers=doc.layers.map((l,i)=>{
    if(i<low||i>high)return l
    const folders=l.folders.slice()
    folders.splice(depth,1,...(updated?[updated]:[]))
    const result={...l,folders}
    if(!folders.length)delete result.folders
    return result
  })
  return snapshot({...doc,layers})
}

export function moveGroup(doc,id,direction){
  const info=groupInfo(doc,id)
  const next=info[direction]
  if(!next)return doc
  const {low,high}=info,layers=doc.layers.slice()
  const batch=layers.splice(low,high-low+1)
  layers.splice(direction==='up'?next[1]+1-batch.length:next[0],0,...batch)
  return snapshot({...doc,layers})
}

export function copyGroup(doc,id){
  const {low,high,depth,canCopy}=groupInfo(doc,id)
  check(canCopy,'A composition can have at most 64 layers.')
  const ids=new Map(),layers=doc.layers.slice()
  function fresh(key){
    if(!ids.has(key))ids.set(key,crypto.randomUUID())
    return ids.get(key)
  }
  const copies=layers.slice(low,high+1).map(layer=>({
    ...layer,id:fresh(layer.id),...(layer.clipTo?{clipTo:fresh(layer.clipTo)}:{}),
    folders:layer.folders.map((f,i)=>i<depth?f:{...f,id:fresh(f.id),name:i===depth?f.name.slice(0,251)+' copy':f.name})
  }))
  layers.splice(high+1,0,...copies)
  return snapshot({...doc,layers,activeId:ids.get(doc.activeId)||copies.at(-1).id})
}
