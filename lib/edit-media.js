// Photo data URLs are immutable. Store each one once while copying or writing
// a long edit history. Completed strokes are snapshots and share a pool.
function mapMedia(settings,ref,strokeRef) {
  if(!settings)return settings
  const out={...settings}
  if(settings.masks)out.masks=settings.masks.map(mask=>{
    const m={...mask}
    if(m.bitmap)m.bitmap=ref(m.bitmap)
    if(strokeRef&&m.strokes?.length)m.strokes=m.strokes.map(strokeRef)
    return m
  })
  if(settings.sky?.source?.startsWith('data:'))out.sky={...settings.sky,source:ref(settings.sky.source)}
  return out
}

function damaged() {
  throw Error('This project is incomplete or damaged.')
}

function expand(settings,media,strokes) {
  function lookup(i) {
    if(typeof media[i]!=='string')damaged()
    return media[i]
  }
  if(settings?.masks!==undefined){
    if(!Array.isArray(settings.masks))damaged()
    for(const mask of settings.masks){
      if(Number.isInteger(mask?.bitmap))mask.bitmap=lookup(mask.bitmap)
      if(strokes&&Array.isArray(mask?.strokes))mask.strokes=mask.strokes.map(s=>{
        if(!Number.isInteger(s))return s
        const stroke=strokes[s]
        if(!stroke||!Array.isArray(stroke.points))damaged()
        return stroke
      })
    }
  }
  if(Number.isInteger(settings?.sky?.source))settings.sky.source=lookup(settings.sky.source)
  return settings
}

export function compactHistory(data) {
  const images=new Map(),paths=new Map()
  function index(pool,value){
    if(!pool.has(value))pool.set(value,pool.size)
    return pool.get(value)
  }
  const history=data.history.map(step=>({
    ...step,settings:mapMedia(step.settings,v=>index(images,v),s=>index(paths,s)),
  }))
  return {data:{...data,history},bitmaps:[...images.keys()],strokes:[...paths.keys()]}
}

export function restoreMedia(data,bitmaps,strokes=[]) {
  let count=0
  for(const step of data.history){
    for(const m of expand(step?.settings,bitmaps,strokes)?.masks||[]){
      if(!Array.isArray(m?.strokes))continue
      for(const stroke of m.strokes)count+=stroke?.points?.length||0
      // Bound the expanded validation and replay cost of repeated references.
      if(count>12000000)throw Error('This mask history is too large to replay.')
    }
  }
  return data
}

export function copySettings(settings) {
  const media=[]
  const numbers=mapMedia(settings,value=>media.push(value)-1)
  return expand(structuredClone(numbers),media)
}

export function sameEdit(a,b) {
  // Comparing large base64 strings as values avoids two huge JSON copies.
  const values=[]
  const first=mapMedia(a,value=>values.push(value)-1)
  let count=0,match=true
  const second=mapMedia(b,value=>{
    if(values[count]!==value)match=false
    return count++
  })
  return match&&count===values.length&&JSON.stringify(first)===JSON.stringify(second)
}

// Only history snapshots share completed strokes. Mutable working settings
// always get their own point arrays from copySettings.
export function snapshot(settings,last) {
  const copy=copySettings(settings)
  copy.masks?.forEach((m,i)=>m.strokes?.forEach((s,j)=>{
    const prior=last.masks?.[i]?.strokes?.[j]
    if(prior&&JSON.stringify(s)===JSON.stringify(prior))m.strokes[j]=prior
  }))
  return copy
}

export function cloneEdits(data) {
  const {data:small,bitmaps,strokes}=compactHistory(data)
  const copy=structuredClone({small,strokes})
  return restoreMedia(copy.small,bitmaps,copy.strokes)
}
