// All models in one short-lived vision worker share a single WASM runtime.
// Request a fresh tensor view after allocation or inference can grow memory.
let runtime
export async function modelRunner(base,model) {
  const load=async name=>{
    const res=await fetch(new URL(name,base))
    if(!res.ok)throw Error('Could not load the local selection model.')
    return new Uint8Array(await res.arrayBuffer())
  }
  runtime??=load('tflite_web_api_cc_simd.wasm').then(wasmBinary=>tflite_web_api_ModuleFactory({wasmBinary}))
  const [weights,lib]=await Promise.all([load(model+'.tflite'),runtime])
  const addr=lib._malloc(weights.length)
  lib.HEAPU8.set(weights,addr)
  const result=lib.TFLiteWebModelRunner.CreateFromBufferAndOptions(addr,weights.length,{
    numThreads:1,enableProfiling:false,maxProfilingBufferEntries:1024,
  })
  if(!result.ok())throw Error('Could not initialize the local selection model.')
  const runner=result.value()
  const output=index=>runner.GetOutputs().get(index).data()
  return {
    output,
    input:()=>runner.GetInputs().get(0).data(),
    infer(){
      if(!runner.Infer())throw Error('Local selection failed.')
      return output(0)
    },
  }
}

export function subject(runner,rgb,{x,y}) {
  const input=runner.input()
  if(input.length!==rgb.length)throw Error('Invalid subject model size.')
  for(let i=0;i<rgb.length;i++)input[i]=i%4===3?0:rgb[i]/255
  const coordinate=v=>Math.max(0,Math.min(511,Math.floor(v*512)))
  const u=coordinate(x),v=coordinate(y)
  for(let j=Math.max(v-1,0);j<=Math.min(v+1,511);j++){
    for(let i=Math.max(u-1,0);i<=Math.min(u+1,511);i++)input[(j*512+i)*4+3]=1
  }
  const mask=runner.infer()
  if(mask.length!==512*512)throw Error('Invalid subject output.')
  return mask[v*512+u]>=.35?mask:null
}

export function sky(runner,rgb) {
  const input=runner.input()
  if(input.length*4!==rgb.length*3)throw Error('Invalid sky model size.')
  for(let i=0,j=0;i<rgb.length;i+=4){
    input[j++]=(rgb[i]/255-.485)/.229
    input[j++]=(rgb[i+1]/255-.456)/.224
    input[j++]=(rgb[i+2]/255-.406)/.225
  }
  const map=runner.infer()
  if(map.length*4!==rgb.length)throw Error('Invalid sky output.')
  return map
}

export const parts={people:[1,2,3,4,5],hair:[1],skin:[2,3],body:[2],face:[3],clothes:[4],accessories:[5]}

export function portraitLogits(runner,rgb) {
  const input=runner.input()
  if(input.length*4!==rgb.length*3)throw Error('Invalid portrait model size.')
  for(let i=0,j=0;i<rgb.length;i+=4){
    input[j++]=rgb[i]/127.5-1
    input[j++]=rgb[i+1]/127.5-1
    input[j++]=rgb[i+2]/127.5-1
  }
  return runner.infer()
}

export function people(runner,rgb,part) {
  return probabilities(portraitLogits(runner,rgb),part)
}

// The final convolution outputs logits. Normalize across the six labels
// at each pixel before combining semantic regions (e.g. face + body).
export function probabilities(logits,part) {
  if(logits.length!==256*256*6||!Object.hasOwn(parts,part))throw Error('Invalid portrait selection.')
  const map=new Float32Array(logits.length/6),classes=parts[part]
  for(let i=0,n=0;i<logits.length;i+=6,n++){
    let top=logits[i]
    for(let k=1;k<6;k++)top=Math.max(top,logits[i+k])
    let sum=0,selected=0
    for(let k=0;k<6;k++){
      const p=Math.exp(logits[i+k]-top)
      sum+=p
      if(classes.includes(k))selected+=p
    }
    map[n]=selected/sum
  }
  return map
}

// Select the face nearest the click. Grow through confident pixels first.
// A two-pixel halo retains the matte's native soft edge without following
// a low-probability bridge to another face.
export function pickFace(map,point) {
  const width=256
  const x=Math.floor(point.x*width),y=Math.floor(point.y*width)
  let start=-1,distance=9
  for(let i=0;i<map.length;i++){
    if(map[i]<.5)continue
    const d=Math.hypot(i%width-x,Math.floor(i/width)-y)
    if(d<distance){distance=d;start=i}
  }
  const miss='Click on a cheek or forehead to select one face.'
  if(start<0)throw Error(miss)
  const queue=new Uint32Array(map.length),seen=new Uint8Array(map.length)
  let end=1
  queue[0]=start
  seen[start]=1
  function add(i){
    if(!seen[i]&&map[i]>.36){seen[i]=1;queue[end++]=i}
  }
  for(let next=0;next<end;next++){
    const i=queue[next]
    if(i%width)add(i-1)
    if(i%width<width-1)add(i+1)
    if(i>=width)add(i-width)
    if(i<map.length-width)add(i+width)
  }
  if(end<16)throw Error(miss)
  const picked=new Float32Array(map.length)
  for(let n=0;n<end;n++){
    const i=queue[n],u=i%width,v=i-u
    for(let j=Math.max(v-2*width,0);j<=Math.min(v+2*width,map.length-width);j+=width){
      for(let k=Math.max(u-2,0);k<=Math.min(u+2,width-1);k++)picked[j+k]=map[j+k]
    }
  }
  return picked
}
