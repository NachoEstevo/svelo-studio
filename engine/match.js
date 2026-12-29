// One immutable source per repair. Rebuild the 9×9 (at most) target from
// live pixels and confidence after every overlap. Donor validity reuses the
// summed-area mask, so the mask and filled map never cross into WASM.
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
  return function matcher(rgba,mask,width,radius,filled,{valid,pool},scene) {
    const deep=rgba instanceof Uint16Array
    const height=mask.length/width
    if ((!deep && !(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) ||
        !(mask instanceof Uint8Array) || !(filled instanceof Uint8Array) ||
        filled.length!==mask.length || rgba.length!==4*mask.length) {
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
    const size=SOURCE+rgba.byteLength+(scene?AFFINITY_BYTES+mapSize:0)
    if (size>capacity) {
      const next=wasm.blood_alloc(size,16)>>>0
      if (!next) throw RangeError('Not enough memory for patch matching.')
      if (ptr) wasm.blood_free(ptr,capacity)
      ptr=next
      capacity=size
    }
    const buffer=wasm.memory.buffer,version=++generation
    const Pixels=deep?Uint16Array:Uint8Array
    new Pixels(buffer,ptr+SOURCE,rgba.length).set(rgba)
    const affinityPtr=ptr+SOURCE+rgba.byteLength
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
    const offsets=new Uint32Array(buffer,ptr+OFFSETS,SAMPLES)
    const taps=new Float64Array(buffer,ptr+TAPS,4*SAMPLES)
    const list=new Float64Array(buffer,ptr+LIST,2*CANDIDATES)
    const result=new Float64Array(buffer,ptr+RESULT,5)
    const step=Math.ceil(radius/4),corner=radius*(width+1)
    const reach=Math.min(200,16*radius),stride=Math.ceil(reach/AXIS)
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

    return function matchAt(center,hints) {
      if (version!==generation || buffer!==wasm.memory.buffer) throw Error('Expired patch source.')
      if (!Number.isInteger(center) || center<0 || center>=mask.length) throw RangeError('Invalid patch center.')
      const x=center%width
      // Only the four penalties for the target cell are needed per call.
      if(scene)target=CLASSES*(lookup[CELLS+width+(center-x)/width]+lookup[CELLS+x])
      count=total=used=0
      for(let y=-radius;y<=radius;y+=step)for(let j=-radius;j<=radius;j+=step){
        const q=center+y*width+j
        if(q<0||q>=mask.length||x+j<0||x+j>=width)continue
        const weight=!mask[q] ? 1 : filled[q] ? overlap : prior
        total+=weight
        offsets[count]=4*(q-center+corner)
        taps[4*count]=rgba[4*q]
        taps[4*count+1]=rgba[4*q+1]
        taps[4*count+2]=rgba[4*q+2]
        taps[4*count+3]=weight
        count++
      }
      result[0]=Infinity
      for(const d of hints) {
        if(used===2*HINTS)break
        add(center+d,.48)
      }
      // Search along both axes for aligned road markings and masonry.
      for(let i=-reach;i<=reach;i+=stride){
        if(x+i>=0&&x+i<width)add(center+i,.44+.35*Math.abs(i)/reach)
        add(center+width*i,.65+.28*Math.abs(i)/reach)
      }
      // The stratified pool is already checked against the complete mask.
      let seed=center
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
      return {shift:q-center,bias:[result[2],result[3],result[4]]}
    }
  }
}
