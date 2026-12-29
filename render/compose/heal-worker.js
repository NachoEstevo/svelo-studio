// A classic worker can load the bundled SIMD runtime only on demand.
// Release both WASM heaps with the worker after this single repair.
self.onmessage=async({data})=>{
  try{
    // Let the browser fetch the repair modules and decode the original
    // while Generate loads its model. Both paths reuse one initialization.
    let ready
    if(data.options?.generate){
      importScripts('../../assets/subject/tflite_web_api_cc_simd.js')
      ready=import('./generate.js').then(({prepareGenerator})=>prepareGenerator())
    }
    const repair=import('./heal-patch.js').then(({makeRepair})=>makeRepair(data.asset,data.mask,data.options))
    const [patch]=await Promise.all([repair,ready])
    self.postMessage(patch)
  }catch(error){
    const hint=data.options?.generate?'Generation unavailable. Try Smooth or Texture.':'Could not heal this selection.'
    self.postMessage({error:error.message||hint})
  }
}
