// Classic worker for the bundled TensorFlow Lite Web runtime.
const base=new URL('../assets/subject/',self.location.href)

async function select(kind,rgb,point,scene) {
  const {modelRunner,sky,people,subject}=await import('./selection-model.js')
  if(kind==='subject')return subject(await modelRunner(base,'magic_touch'),rgb,point)
  if(scene){
    const {alignSky,sceneScores,upsample}=await import('./landscape.js')
    if(kind!=='sky'){
      const labels=kind==='water'?[22,27]:[5,10,18]
      return upsample(sceneScores(await modelRunner(base,'landscape'),scene,labels))
    }
    const [fine,context]=await Promise.allSettled([modelRunner(base,'sky'),modelRunner(base,'landscape')])
    // Either bundled model can work alone on a partial or older installation.
    if(context.status==='rejected'){
      if(fine.status==='rejected')throw fine.reason
      return sky(fine.value,rgb)
    }
    const map=sceneScores(context.value,scene)
    if(fine.status==='rejected')return upsample(map)
    return alignSky(sky(fine.value,rgb),map)
  }
  return people(await modelRunner(base,'people'),rgb,kind)
}

async function selectionMask({kind,point,low,detail,w,h,edge,scene}) {
  if(kind!=='fastSky')importScripts(new URL('tflite_web_api_cc_simd.js',base).href)
  if(kind==='face'&&point){
    const {modelRunner}=await import('./selection-model.js')
    const {refineFace}=await import('./face-refine.js')
    return refineFace(await modelRunner(base,'people'),low,detail,w,h,point)
  }
  const {selectSky,refineMask}=await import('./subject-refine.js')
  const map=kind==='fastSky'?selectSky(low):await select(kind,low,point,scene)
  const {fitMatte}=await import('../engine/matte.js')
  const terms=scene?await fitMatte(low,map):null
  return kind==='sky'&&terms
    ?(await import('./landscape.js')).refineSky(low,map,terms,detail,w,h)
    :refineMask(low,map,detail,w,h,edge,terms)
}

self.onmessage=async({data})=>{
  try {
    const {kind,w,h,scene}=data
    const mask=await selectionMask(data)
    if(data.bounds){
      const {limitSubject}=await import('./subject-box.js')
      limitSubject(mask,w,h,data.bounds)
    }
    let active=0
    for(let i=0;i<mask.length;i+=4)if(mask[i]>127)active++
    if(kind==='sky'&&active<w*h*.03)throw Error('No clear sky found. Try skyline detection or paint a mask.')
    if(scene&&active<w*h*.015)throw Error('No clear '+kind+' found. Try a brush or a color range.')
    if(active<Math.max(4,w*h*.0002))throw Error('No clear selection found. Try Subject or a brush.')
    self.postMessage({mask},[mask.buffer])
  } catch(e) {
    self.postMessage({error:e instanceof WebAssembly.CompileError?
      'Enable WebAssembly SIMD for smart masks.':e.message})
  }
}
