import {renderDeep} from './deep-render.js'

self.onmessage=async ({data:{doc,maxEdge,colorSpace}})=>{
  try{
    const onProgress=progress=>self.postMessage({progress})
    self.postMessage({blob:await renderDeep(doc,{maxEdge,colorSpace,onProgress})})
  }catch(error){
    self.postMessage({error:error.message||'Could not render this 16-bit PNG.'})
  }
}
