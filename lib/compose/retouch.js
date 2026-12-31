import {originalAsset} from './original.js'
import {activeLayer} from './document.js'
import {placeStroke,canRetouch} from './repair.js'

// Compose serializes commits. Only the current photo and GPU program stay
// warm between nearby strokes. Cancel also releases the decoded master.
export function retouchSession(lifetime){
  let worker,last,timer
  // Immutable photo and patch identities exclude moved, hidden, replaced
  // and undone repairs. Neither a decoded source nor a layer is kept alive.
  const wires=new WeakMap()
  function release(){
    clearTimeout(timer)
    worker?.terminate()
    worker=last=null
  }
  lifetime.addEventListener('abort',release,{once:true})
  async function apply(doc,stroke,name,signal){
    if(!canRetouch(doc))throw Error('Choose an unlocked photo without a mask.')
    const photo=activeLayer(doc)
    const input=await originalAsset(photo.asset,signal)
    signal.throwIfAborted()
    lifetime.throwIfAborted()
    if(last!==input)release()
    clearTimeout(timer)
    worker??=new Worker(new URL('../../render/compose/retouch-worker.js',import.meta.url),{type:'module'})
    let cancel
    try{
      const patch=await new Promise((resolve,reject)=>{
        cancel=()=>reject(signal.reason||lifetime.reason)
        signal.addEventListener('abort',cancel,{once:true})
        lifetime.addEventListener('abort',cancel,{once:true})
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
        worker.onerror=()=>reject(Error('Could not open Retouch. Check WebGL support and try again.'))
        const known=stroke.preset&&wires.get(photo)
        if(known){
          const above=doc.layers.slice(doc.layers.indexOf(photo)+1)
          stroke={...stroke,existing:above.map(layer=>known.get(layer)).filter(Boolean)}
        }
        worker.postMessage({asset:input===last?null:input,stroke})
      })
      signal.throwIfAborted()
      last=input
      worker.onmessage=worker.onerror=null
      timer=setTimeout(release,20000)
      const next=placeStroke(doc,patch,name)
      if(patch.wire){
        if(!wires.has(photo))wires.set(photo,new WeakMap())
        const layer=next.layers.find(l=>l.asset===patch.asset)
        wires.get(photo).set(layer,patch.wire)
      }
      return next
    }catch(error){
      release()
      throw error
    }finally{
      signal.removeEventListener('abort',cancel)
      lifetime.removeEventListener('abort',cancel)
    }
  }
  return {apply,release}
}
