// A classic worker can load the bundled SIMD runtime only on demand.
// Release both WASM heaps with the worker after this single repair.
self.onmessage=async({data})=>{
  try{
    if(data.options?.generate)importScripts('../../assets/subject/tflite_web_api_cc_simd.js')
    const {makeRepair}=await import('./heal-patch.js')
    self.postMessage(await makeRepair(data.asset,data.mask,data.options))
  }catch(error){
    const hint=data.options?.generate?'Generation unavailable. Try Smooth or Texture.':'Could not heal this selection.'
    self.postMessage({error:error.message||hint})
  }
}
