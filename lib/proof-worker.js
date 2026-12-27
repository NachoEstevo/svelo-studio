import {buildProof,validateProfile,maxProfileSize} from './proof.js'
import {fingerprint} from './fingerprint.js'

self.onmessage=async ({data:{file,options}})=>{
  try {
    if (file.size>maxProfileSize||options.display?.size>maxProfileSize) throw Error('Choose an ICC profile up to 32 MB.')
    const bytes=new Uint8Array(await file.arrayBuffer())
    const space=validateProfile(bytes)
    const response=await fetch(new URL('../assets/proof/lcms.wasm',import.meta.url))
    if (!response.ok) throw Error('Could not load the local proof engine.')
    const wasm=await WebAssembly.compile(await response.arrayBuffer())
    const bitDepth=16
    const table=await buildProof(wasm,bytes,{...options,bitDepth})
    let monitorHash=''
    if (options.display) {
      const monitor=new Uint8Array(await options.display.arrayBuffer())
      const warnings=await buildProof(wasm,monitor,{monitor:true,bpc:false,inputSpace:options.inputSpace,bitDepth})
      if (crypto.subtle) monitorHash=await fingerprint(monitor)
      // Two independent gamut tests occupy the low and high bits of alpha.
      for (let i=3;i<table.length;i+=4) table[i]+=warnings[i]
    }
    const hash=crypto.subtle?await fingerprint(bytes):''
    self.postMessage({table,space,hash,monitorHash},[table.buffer])
  } catch (error) {
    self.postMessage({error:error instanceof WebAssembly.RuntimeError
      ? 'This profile could not be read. Try a different ICC file.' : error.message})
  }
}
