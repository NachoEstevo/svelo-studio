import {buildProof,validateProfile} from './proof.js'

self.onmessage = async ({data:{file,options}}) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const space = validateProfile(bytes)
    const response = await fetch(new URL('../assets/proof/lcms.wasm',import.meta.url))
    if (!response.ok) throw Error('Could not load the local proof engine.')
    const wasm = await response.arrayBuffer()
    const table = await buildProof(wasm, bytes, options)
    if (options.display) {
      const monitor = new Uint8Array(await options.display.arrayBuffer())
      const warnings = await buildProof(wasm, monitor, {monitor:true, bpc:false})
      // Two independent gamut tests occupy the low and high bits of alpha.
      for (let i=3;i<table.length;i+=4) table[i]+=warnings[i]
    }
    self.postMessage({table,space},[table.buffer])
  } catch (error) {
    self.postMessage({error:error instanceof WebAssembly.RuntimeError
      ? 'This profile could not be read. Try a different ICC file.' : error.message})
  }
}
