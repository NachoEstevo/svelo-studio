import {originalAsset} from './original.js'
import {activeLayer} from './document.js'
import {placeStroke,canRetouch} from './repair.js'

// Compose serializes commits. Only the current photo and GPU program stay
// warm between nearby strokes. Cancel also releases the decoded master.
export function retouchSession(lifetime){
  let worker,last,timer
  function release(){
    clearTimeout(timer)
    worker?.terminate()
    worker=last=null
  }
  lifetime.addEventListener('abort',release,{once:true})
  async function apply(doc,stroke,name,signal){
    if(!canRetouch(doc))throw Error('Choose an unlocked photo without a mask.')
    const input=await originalAsset(activeLayer(doc).asset,signal)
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
        worker.postMessage({asset:input===last?null:input,stroke})
      })
      signal.throwIfAborted()
      last=input
      worker.onmessage=worker.onerror=null
      timer=setTimeout(release,20000)
      return placeStroke(doc,patch,name)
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
