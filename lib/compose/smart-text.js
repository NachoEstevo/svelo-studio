// Every instance carries the editable source so a single exported layer is
// self-contained. Geometry, masks and layer effects belong to the instance.
const fields=['text','font','weight','inkBounds','size','tracking','lineHeight','align','color','style']

export function syncSmartText(layers,edited,changes){
  const keys=fields.filter(key=>Object.hasOwn(changes,key))
  if(!keys.length)return
  // Locking protects direct edits and placement. A linked instance, even
  // when hidden or locked, still renders the same source as its siblings.
  layers.forEach((layer,i)=>{
    if(layer.id===edited.id||layer.smartId!==edited.smartId)return
    const next={...layer}
    for(const key of keys)next[key]=changes[key]
    layers[i]=next
  })
}

function sameSource(a,b){
  return fields.every(key=>{
    if(a[key]===b[key])return true
    // Validation has expanded both style objects to the full set of keys.
    return key==='style'&&a.style&&b.style&&Object.keys(a.style).every(k=>a.style[k]===b.style[k])
  })
}

export function checkSmartText(layers,layerIds){
  const sources=new Map()
  for(const layer of layers){
    const id=layer.smartId
    if(!id)continue
    if(layerIds.has(id))throw Error('Smart Text source and layer IDs must be distinct.')
    const first=sources.get(id)
    if(first&&!sameSource(first,layer))throw Error('Linked Smart Text layers have inconsistent content.')
    sources.set(id,layer)
  }
  for(const layer of layers){
    if(layer.folders?.some(folder=>sources.has(folder.id))){
      throw Error('Smart Text source and group IDs must be distinct.')
    }
  }
}
