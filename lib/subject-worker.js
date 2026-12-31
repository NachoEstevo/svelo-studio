// Classic worker for the bundled TensorFlow Lite Web runtime.
const base=new URL('../assets/subject/',self.location.href)
// A worker serves one selection, including its optional wider view.
let subjectRunner

async function landscape({kind,low,scene,cached,keep}) {
  const {modelRunner,sky}=await import('./selection-model.js')
  const {alignSky,sceneLabels,sceneLogits,sceneProbabilities,upsample}=await import('./landscape.js')
  const [context,fine]=await Promise.allSettled([
    cached||modelRunner(base,'landscape'),
    kind==='sky'?modelRunner(base,'sky'):null
  ])
  // Either bundled sky model can work alone on a partial installation.
  if(context.status==='rejected'){
    if(!fine.value)throw context.reason
    return {map:sky(fine.value,low)}
  }
  const raw=cached||sceneLogits(context.value,scene)
  const map=sceneProbabilities(raw,sceneLabels[kind])
  const logits=keep?raw.slice():undefined
  return {map:fine.value?alignSky(sky(fine.value,low),map):upsample(map),logits}
}

async function selectionMask(data,{selectSky,refineMask,uncertainPeople}) {
  const {kind,point,low,detail,w,h,edge,scene,cached,keep}=data
  if(kind==='fastSky')return {mask:refineMask(low,selectSky(low),detail,w,h,edge)}
  if(!subjectRunner&&(!cached||kind==='sky'))importScripts(new URL('tflite_web_api_cc_simd.js',base).href)
  if(kind==='subject'){
    const {modelRunner,subject}=await import('./selection-model.js')
    subjectRunner??=await modelRunner(base,'magic_touch')
    const predict=p=>subject(subjectRunner,low,p)
    const map=data.bounds?(await import('./subject-box.js')).boxedSubject(data,predict):predict(point)
    if(!map)throw Error('Click closer to the center of the subject.')
    return {mask:refineMask(low,map,detail,w,h,edge)}
  }
  if(!scene){
    const {modelRunner,portraitLogits,probabilities}=await import('./selection-model.js')
    const runner=cached?null:await modelRunner(base,'people')
    const raw=cached||portraitLogits(runner,low)
    const map=probabilities(raw,kind)
    // A weak face can trigger a second inference, overwriting the first tensor.
    const logits=keep?raw.slice():undefined
    let terms
    if(kind==='people'){
      // Preserve the bilateral matte if a partial installation lacks Blood.
      try{
        const {fitMatte}=await import('../engine/matte.js')
        terms=await fitMatte(low,map)
      }catch{}
    }
    const mask=kind==='face'&&point?
      (await import('./face-refine.js')).refineFace(runner,low,detail,w,h,point,map):
      refineMask(low,map,detail,w,h,edge,terms,kind)
    return {mask,logits,uncertain:kind==='people'&&uncertainPeople(map)}
  }
  const {map,logits}=await landscape(data)
  const {fitMatte}=await import('../engine/matte.js')
  const terms=await fitMatte(low,map)
  if(kind==='sky'&&terms){
    const {refineSky}=await import('./landscape.js')
    return {...refineSky(low,map,terms,detail,w,h),logits}
  }
  return {mask:refineMask(low,map,detail,w,h,edge,terms),logits}
}

self.onmessage=async({data})=>{
  try {
    // Compose applies source alpha when rendering. Keep transparent holes,
    // but avoid attenuating a translucent edge twice during refinement.
    if(data.alpha){
      const {detail}=data
      for(let i=3;i<detail.length;i+=4)if(detail[i])detail[i]=255
    }
    const refinement=await import('./subject-refine.js')
    const {mask,detected,logits,uncertain}=await selectionMask(data,refinement)
    if(data.bounds){
      const {limitSubject}=await import('./subject-box.js')
      limitSubject(mask,data.w,data.h,data.bounds)
    }
    refinement.checkSelection(mask,data,detected)
    if(data.alpha){
      for(let i=0;i<mask.length;i+=4){
        mask[i+3]=mask[i]
        mask[i]=mask[i+1]=mask[i+2]=255
      }
    }
    self.postMessage({mask,logits,uncertain},logits?[mask.buffer,logits.buffer]:[mask.buffer])
  } catch(e) {
    self.postMessage({error:e instanceof WebAssembly.CompileError?
      'Enable WebAssembly SIMD for smart masks.':e.message})
  }
}
