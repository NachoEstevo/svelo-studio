// The GPU keeps both authored tables. The meter can amortize their blend
// across 65,536 samples and reuse it for every subsequent exposure change.
// Allocate no table storage until a mapped sample or reading is requested.
export function mapWorkspace(wasm,allocate) {
  let ptr=0,capacity=0,last=null,lastWeight
  let cache=0,cacheSize=0,meterMap=null,meterCount=0
  return function prepare(map,count=0) {
    if(!map)return null
    const {dims,encoding,tables,weight}=map
    const [first,second]=tables
    const size=first.length
    if(tables!==last){
      if(dims[0]<1||dims[1]<2||dims[2]<1||size!==dims[0]*dims[1]*dims[2]*3||
        (second&&second.length!==size))throw Error('Invalid camera profile map size.')
      const bytes=(4+size*(second?3:1))*4
      if(bytes>capacity){
        const next=allocate(bytes)
        if(ptr)wasm.blood_free(ptr,capacity)
        ptr=next
        capacity=bytes
      }
      // H,S,V,encoding, then the blended values, then the optional pair.
      const buffer=new Float32Array(wasm.memory.buffer,ptr,bytes/4)
      buffer.set(dims)
      buffer[3]=encoding
      buffer.set(first,second?4+size:4)
      if(second)buffer.set(second,4+2*size)
      last=tables
      lastWeight=undefined
      meterMap=null
    }
    if(second&&weight!==lastWeight){
      wasm.blend_maps(ptr+16+size*4,2*size,weight,ptr+16,size)
      lastWeight=weight
    }
    // A camera plan is stable across exposure, tone and calibration edits.
    // Blood checks each input too, so a refined proxy can reuse this buffer.
    const reuse=map===meterMap&&meterCount===count
    if(count){
      const bytes=count*6*4
      if(bytes>cacheSize){
        const next=allocate(bytes)
        if(cache)wasm.blood_free(cache,cacheSize)
        cache=next
        cacheSize=bytes
      }
      meterMap=map
      meterCount=count
    }
    return {ptr,length:4+size,cache,reuse}
  }
}
