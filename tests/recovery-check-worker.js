// One file per worker bounds memory on long runs. Send only the small
// linear regions needed by the shader check back to the page.
import {files} from '../docs/recovery-check/inputs.js'
import {developRaw} from '../lib/raw-decode.js'
import {extract} from './recovery-check.js'

self.onmessage=async({data:{file,name,regions}})=>{
  try{
    const input=await file.arrayBuffer()
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',input))
    const sha=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
    if(sha!==files[name].sha256)throw Error('Unexpected file digest for '+name)
    const image=await developRaw(input,'scene',{parallel:false})
    if(!image.scene.clipLevels||image.scene.model!==files[name].camera)throw Error('Unexpected camera data in '+name)
    const samples=regions.map(region=>{
      const reference=region.reference===name
      const frame=extract(image,region,reference)
      return {label:region.label,reference,frame}
    })
    self.postMessage({samples},samples.map(s=>s.frame.raw16.buffer))
  }catch(error){
    self.postMessage({error:error.message})
  }
}
