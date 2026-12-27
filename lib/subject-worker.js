// Classic worker for the unmodified TensorFlow Lite browser runtime.
async function subject(rgb,{x,y}) {
  const base=new URL('../assets/subject/',self.location.href)
  importScripts(new URL('tflite_web_api_cc_simd.js',base).href)
  const load=async name=>{
    const res=await fetch(new URL(name,base))
    if(!res.ok) throw Error('Could not load the local selection model.')
    return new Uint8Array(await res.arrayBuffer())
  }
  const [model,wasmBinary]=await Promise.all([load('magic_touch.tflite'),load('tflite_web_api_cc_simd.wasm')])
  const lib=await tflite_web_api_ModuleFactory({wasmBinary})
  const addr=lib._malloc(model.length)
  lib.HEAPU8.set(model,addr)
  const result=lib.TFLiteWebModelRunner.CreateFromBufferAndOptions(addr,model.length,{
    numThreads:1,enableProfiling:false,maxProfilingBufferEntries:1024,
  })
  if(!result.ok()) throw Error('Could not initialize the local subject model.')
  const runner=result.value()
  const input=runner.GetInputs().get(0).data()
  for(let i=0;i<rgb.length;i++) input[i]=i%4===3?0:rgb[i]/255
  // RGB and a sparse location prior occupy the four channels of MagicTouch.
  const coordinate=v=>Math.max(0,Math.min(511,Math.floor(v*512)))
  const u=coordinate(x),v=coordinate(y)
  for(let j=Math.max(v-1,0);j<=Math.min(v+1,511);j++){
    for(let i=Math.max(u-1,0);i<=Math.min(u+1,511);i++) input[(j*512+i)*4+3]=1
  }
  if(!runner.Infer()) throw Error('Local subject selection failed.')
  const mask=runner.GetOutputs().get(0).data()
  if(mask.length!==512*512||mask[v*512+u]<0.35) throw Error('Click closer to the center of the subject.')
  return mask
}

self.onmessage=async({data:{kind,point,low,detail,w,h}})=>{
  try {
    const {selectSky,refineMask}=await import('./subject-refine.js')
    const map=kind==='sky'?selectSky(low):await subject(low,point)
    const mask=refineMask(low,map,detail,w,h)
    self.postMessage({mask},[mask.buffer])
  } catch(e) {
    self.postMessage({error:e instanceof WebAssembly.CompileError?
      'Enable WebAssembly SIMD for subject selection.':e.message})
  }
}
