import {loadSources} from './deep-source.js'
import {createRetoucher} from './retouch.js'

let render,source
self.onmessage=async({data:{asset,stroke}})=>{
  try{
    render??=createRetoucher()
    if(asset)source=(await loadSources(new Set([asset]))).get(asset)
    self.postMessage(await render(source,stroke))
  }catch(error){self.postMessage({error:error.message||'Could not retouch this photo.'})}
}
