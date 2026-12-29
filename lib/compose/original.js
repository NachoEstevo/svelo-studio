// A progressive layer is local to one open workspace. It has no encoded
// bytes until the master finishes. There is deliberately no preview Blob
// that a caller could accidentally archive, export or persist.
const jobs=new WeakMap()
export const isDeveloping=asset=>jobs.has(asset)
export const availableAsset=asset=>jobs.has(asset)?jobs.get(asset).result:asset

export function developingAsset(render,signal){
  let running,result
  const asset=Object.freeze({type:'image/png',get size(){return result?.size??0}})
  async function original(){
    signal.throwIfAborted()
    if(result)return result
    if(!running){
      running=Promise.resolve().then(()=>render(signal)).then(blob=>{
        signal.throwIfAborted()
        if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size||blob.size>256*1024*1024){
          throw Error('The full-resolution layer could not be saved. Use a smaller crop in Develop.')
        }
        result=blob
        render=null
        return blob
      }).finally(()=>{running=null})
    }
    return running
  }
  jobs.set(asset,{original,get result(){return result}})
  return asset
}

// A canceled download stops waiting. Other readers, in particular the
// autosave that protects the first edits, still need the same render.
export async function originalAsset(asset,signal){
  signal?.throwIfAborted()
  const read=jobs.get(asset)?.original
  if(!read)return asset
  if(!signal)return read()
  let stop
  const abort=new Promise((_,reject)=>{
    stop=()=>reject(signal.reason)
    signal.addEventListener('abort',stop,{once:true})
  })
  try{return await Promise.race([read(),abort])}
  finally{signal.removeEventListener('abort',stop)}
}

export async function originalDocument(doc,signal){
  signal?.throwIfAborted()
  if(!doc.layers.some(l=>jobs.has(l.asset)))return doc
  const layers=await Promise.all(doc.layers.map(async layer=>jobs.has(layer.asset)?
    {...layer,asset:await originalAsset(layer.asset,signal)}:layer))
  signal?.throwIfAborted()
  return {...doc,layers}
}
