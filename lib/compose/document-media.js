import {check,snapshot,maxLayers} from './document-layer.js'

export function splitMedia(doc) {
  const entries=new Map()
  function index(blob) {
    if(!entries.has(blob))entries.set(blob,entries.size)
    return entries.get(blob)
  }
  const state=snapshot(doc)
  const layers=state.layers.map(layer=>{
    const copy={...layer}
    if(copy.asset)copy.asset=index(copy.asset)
    if(copy.mask)copy.mask=index(copy.mask)
    return copy
  })
  return {state:{...state,layers},blobs:[...entries.keys()]}
}

export function restoreMedia(state,blobs) {
  check(Array.isArray(state?.layers)&&state.layers.length<=maxLayers)
  const used=new Set()
  function lookup(index) {
    check(Number.isInteger(index)&&index>=0&&index<blobs.length)
    used.add(index)
    return blobs[index]
  }
  const layers=state.layers.map(item=>{
    check(item&&typeof item==='object'&&!Array.isArray(item))
    const layer={...item}
    if(layer.type==='image')layer.asset=lookup(item.asset)
    if(item.mask!==null)layer.mask=lookup(item.mask)
    return layer
  })
  check(used.size===blobs.length)
  return snapshot({...state,layers})
}
