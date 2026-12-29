// Rebuild the 9×9 (at most) target from live pixels after every overlap.
// Donor validity reuses the summed-area mask and excludes the whole repair.
const SAMPLES = 81
const RANDOM = 165, SCENE_RANDOM = 48
const CELLS = 16*16, CLASSES = 4, AFFINITY_BYTES = CELLS*CLASSES*4
const HINTS = 4, AXIS = 96
const CANDIDATES = HINTS + 2*(2*AXIS+1) + Math.max(RANDOM,SCENE_RANDOM)
// Pad the odd number of uint32 offsets to align the float64 arrays.
const OFFSETS = 0, TAPS = 4*(SAMPLES+1), LIST = TAPS + 32*SAMPLES
const RESULT = LIST + 16*CANDIDATES, SOURCE = RESULT + 40

export function matchWorkspace(wasm,maxSide) {
  let ptr=0,capacity=0,generation=0
  function prepare(rgba,mask,width,radius,filled,{valid,pool},scene,patch) {
    const deep=rgba instanceof Uint16Array
    const height=mask.length/width
    if ((!deep && !(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) ||
        !(mask instanceof Uint8Array) || rgba.length!==4*mask.length ||
        (!patch && (!(filled instanceof Uint8Array) || filled.length!==mask.length))) {
      throw TypeError('Expected matching RGBA, mask and fill buffers.')
    }
    if (![width,height,radius].every(n=>Number.isInteger(n) && n>0 && n<=maxSide)) {
      throw RangeError('Invalid patch dimensions.')
    }
    const {row,col,labels,affinity}=scene||{}
    if(scene && (!(row instanceof Int32Array) || !(col instanceof Int32Array) ||
        !(labels instanceof Uint8Array) || !(affinity instanceof Float32Array) ||
        row.length!==height || col.length!==width || labels.length!==CELLS || affinity.length!==CELLS*CLASSES ||
        row.some(i=>i<0||i>240||i%16!==0) || col.some(i=>i<0||i>15) ||
        labels.some(i=>i>CLASSES) || affinity.some(a=>!Number.isFinite(a)||a<=0))) {
      throw RangeError('Invalid scene map for patch matching.')
    }
    const mapSize=scene?width+height+CELLS:0
    const area=patch ? patch.confidence.length : 0
    const guideBytes=area*4*rgba.BYTES_PER_ELEMENT
    const size=SOURCE+rgba.byteLength+(scene?AFFINITY_BYTES+mapSize:0)+
      (patch ? guideBytes+area+mask.length : 0)
    if (size>capacity) {
      const next=wasm.blood_alloc(size,16)>>>0
      if (!next) throw RangeError('Not enough memory for patch matching.')
      if (ptr) wasm.blood_free(ptr,capacity)
      ptr=next
      capacity=size
    }
    const buffer=wasm.memory.buffer,version=++generation
    const Pixels=deep?Uint16Array:Uint8Array
    const source=new Pixels(buffer,ptr+SOURCE,rgba.length)
    source.set(rgba)
    const guidePtr=ptr+SOURCE+rgba.byteLength
    const affinityPtr=guidePtr+guideBytes
    const labelsPtr=affinityPtr+AFFINITY_BYTES
    let lookup
    if(scene){
      new Float32Array(buffer,affinityPtr,CELLS*CLASSES).set(affinity)
      // Keep the 16×16 class grid and its native column and row indices
      // together. At most one byte per axis position, even for deep RAWs.
      lookup=new Uint8Array(buffer,labelsPtr,mapSize)
      lookup.set(labels)
      lookup.set(col,CELLS)
      lookup.set(row,CELLS+width)
    }
    const statePtr=affinityPtr+(scene?AFFINITY_BYTES+mapSize:0)
    const confidencePtr=statePtr+mask.length
    const offsets=new Uint32Array(buffer,ptr+OFFSETS,SAMPLES)
    const taps=new Float64Array(buffer,ptr+TAPS,4*SAMPLES)
    const list=new Float64Array(buffer,ptr+LIST,2*CANDIDATES)
    const result=new Float64Array(buffer,ptr+RESULT,5)
    const step=Math.ceil(radius/4),corner=radius*(width+1)
    const reach=Math.min(200,16*radius),stride=Math.ceil(reach/AXIS)
    const axis=[]
    for(let i=-reach;i<=reach;i+=stride){
      axis.push(.44+.35*Math.abs(i)/reach,.65+.28*Math.abs(i)/reach)
    }
    // Evaluate the nearest plausible donors first. A good early score
    // tightens Blood's exact rejection bound for the remaining proposals.
    const order=Array.from({length:axis.length/2},(_,j)=>j)
    if(patch)order.sort((a,b)=>axis[2*a]-axis[2*b])
    const n=Math.min(pool.length,scene?SCENE_RANDOM:RANDOM)
    // Semantic scores let the search rely more on the prediction and
    // aligned proposals, with fewer random locations to score per cell.
    const prior=scene ? .35 : .15,overlap=scene ? .7 : .52
    let count,total,used,target
    function add(q,priority) {
      if(!valid(q))return
      list[used++]=q
      list[used++]=priority
    }
    function score() {
      if (!wasm.match_patch(ptr+SOURCE,deep?0:rgba.length,ptr+SOURCE,deep?rgba.length:0,
          ptr+OFFSETS,count,ptr+TAPS,count*4,total,ptr+LIST,used,ptr+RESULT,5,
          width,corner,scene?labelsPtr:0,mapSize,scene?affinityPtr+4*target:0,scene?CLASSES:0)) {
        throw Error('Invalid donor patch.')
      }
      used=0
      return result[1]
    }

    // A standalone matcher reads caller-managed overlaps. During Generate,
    // both blending and matching share one live WASM crop instead.
    const live=patch?source:rgba
    const unfilled=patch?1:0
    function checkSource(){
      if(version!==generation || buffer!==wasm.memory.buffer)throw Error('Expired patch source.')
    }
    let matched
    function matchAt(center,hints) {
      checkSource()
      matched=undefined
      if (!Number.isInteger(center) || center<0 || center>=mask.length) throw RangeError('Invalid patch center.')
      const x=center%width
      // Only the four penalties for the target cell are needed per call.
      if(scene)target=CLASSES*(lookup[CELLS+width+(center-x)/width]+lookup[CELLS+x])
      count=total=used=0
      for(let y=-radius;y<=radius;y+=step)for(let j=-radius;j<=radius;j+=step){
        const q=center+y*width+j
        if(q<0||q>=mask.length||x+j<0||x+j>=width)continue
        const weight=!mask[q] ? 1 : filled[q]>unfilled ? overlap : prior
        total+=weight
        offsets[count]=4*(q-center+corner)
        taps[4*count]=live[4*q]
        taps[4*count+1]=live[4*q+1]
        taps[4*count+2]=live[4*q+2]
        taps[4*count+3]=weight
        count++
      }
      result[0]=Infinity
      for(const d of hints) {
        if(used===2*HINTS)break
        add(center+d,.48)
      }
      // Search along both axes for aligned road markings and masonry.
      for(let k=0;k<order.length;k++){
        const j=2*order[k],i=order[k]*stride-reach
        if(x+i>=0&&x+i<width)add(center+i,axis[j])
        add(center+width*i,axis[j+1])
      }
      // The stratified pool is already checked against the complete mask.
      let seed=scene?.variation==='detail'?center^0x94d29:scene?.variation==='soft'?center^0x5b3a1:center
      for(let i=0;i<n;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        const q=pool[Math.floor((i+seed/4294967296)*pool.length/n)]
        list[used++]=q
        list[used++]=1
      }
      if(!used)return {}
      let q=score()
      for(let d=4;d>=1;d>>=1){
        for(let y=-1;y<=1;y++)for(let u=-1;u<=1;u++)add(q+d*(u+width*y),.94)
        q=score()
      }
      if(patch){
        matched=center
        return {shift:q-center}
      }
      return {shift:q-center,bias:[result[2],result[3],result[4]]}
    }
    if(!patch)return matchAt
    const {box,confidence,size:stepSize}=patch
    const left=box.left-box.x,top=box.top-box.y
    // The prediction stays fixed. State 0 is intact, 1 is missing, and
    // 2 marks a full-strength overlap for the next matching pass.
    const guide=new Pixels(buffer,guidePtr,4*area)
    filled=new Uint8Array(buffer,statePtr,mask.length)
    filled.set(mask)
    new Uint8Array(buffer,confidencePtr,area).set(confidence)
    for(let j=0;j<box.h;j++){
      const start=4*((top+j)*width+left)
      guide.set(rgba.subarray(start,start+4*box.w),4*j*box.w)
    }
    function blend(center,protect){
      checkSource()
      if(center!==matched || !Number.isFinite(protect))throw Error('Missing patch match.')
      matched=undefined
      if(!wasm.blend_patch(ptr+SOURCE,deep?0:rgba.length,ptr+SOURCE,deep?rgba.length:0,
          statePtr,mask.length,guidePtr,deep?0:4*area,guidePtr,deep?4*area:0,
          confidencePtr,area,ptr+RESULT,5,protect,width,left,top,box.w,center,radius,stepSize)){
        throw Error('Invalid patch blend.')
      }
    }
    function finish(postprocess){
      checkSource()
      postprocess?.({pixels:ptr+SOURCE,mask:statePtr,grid:labelsPtr+CELLS,length:rgba.length,deep},box,scene)
      for(let j=0;j<box.h;j++){
        const start=4*((top+j)*width+left)
        rgba.set(source.subarray(start,start+4*box.w),start)
      }
    }
    return {matchAt,blend,finish}
  }
  function patches(rgba,mask,radius,candidates,scene,box,size,confidence){
    const {width,height,w,h}=box,left=box.left-box.x,top=box.top-box.y
    if(![left,top,w,h,size].every(Number.isInteger) || w<1 || h<1 || size<1 ||
        left<0 || top<0 || left+w>width || top+h>height || width*height!==mask.length ||
        !(confidence instanceof Uint8Array) || confidence.length!==w*h){
      throw RangeError('Invalid texture region.')
    }
    return prepare(rgba,mask,width,radius,null,candidates,scene,{box,size,confidence})
  }
  return {matcher:prepare,patches}
}
