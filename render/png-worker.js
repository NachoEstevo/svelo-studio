import {createPng16} from '../lib/png16.js'

let encoder
self.onmessage=async ({data})=>{
  try{
    if(data.finish){
      self.postMessage({blob:await encoder.finish()})
      return
    }
    encoder??=createPng16(data.width,data.height,data.colorSpace)
    await encoder.write(data.tile,data.pixels)
    self.postMessage({})
  }catch(error){
    encoder?.abort()
    self.postMessage({error:error.message||'Could not encode this 16-bit PNG.'})
  }
}
