// Classic worker for the bundled TensorFlow Lite Web runtime.
const base=new URL('../assets/subject/',self.location.href)

async function select(kind,rgb,point) {
  const {modelRunner,sky,people,subject,pickFace}=await import('./selection-model.js')
  importScripts(new URL('tflite_web_api_cc_simd.js',base).href)
  if(kind==='subject')return subject(await modelRunner(base,'magic_touch'),rgb,point)
  if(kind==='sky')return sky(await modelRunner(base,'sky'),rgb)
  const map=people(await modelRunner(base,'people'),rgb,kind)
  return point&&kind==='face'?pickFace(map,point):map
}

self.onmessage=async({data:{kind,point,low,detail,w,h,edge}})=>{
  try {
    const {selectSky,refineMask}=await import('./subject-refine.js')
    const map=kind==='fastSky'?selectSky(low):await select(kind,low,point)
    const {fitMatte}=await import('../engine/matte.js')
    const terms=kind==='sky'?await fitMatte(low,map):null
    const mask=refineMask(low,map,detail,w,h,edge,terms)
    let active=0
    for(let i=0;i<mask.length;i+=4)if(mask[i]>127)active++
    if(kind==='sky'&&active<w*h*.03)throw Error('No clear sky found. Try skyline detection or paint a mask.')
    if(active<Math.max(4,w*h*.0002))throw Error('No clear selection found. Try Subject or a brush.')
    self.postMessage({mask},[mask.buffer])
  } catch(e) {
    self.postMessage({error:e instanceof WebAssembly.CompileError?
      'Enable WebAssembly SIMD for smart masks.':e.message})
  }
}
