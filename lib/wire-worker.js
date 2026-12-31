import {tracks} from './wire-tracks.js'

self.onmessage=async({data:{data,width,height}})=>{
  try{
    const response=await fetch(new URL('../engine/color.wasm',import.meta.url))
    const {instance}=await WebAssembly.instantiate(await response.arrayBuffer())
    const wasm=instance.exports
    wasm.__wasm_call_ctors?.()
    const side=Math.max(width,height),n=width*height
    const ptr=wasm.blood_alloc(7*n+4*side,16)>>>0
    if(!ptr||!wasm.wire_ridges)throw Error('Reload Svelo to use wire detection.')
    const line=ptr+data.byteLength,result=line+side*4
    new Uint8Array(wasm.memory.buffer,ptr,data.byteLength).set(data)
    const lines=[]
    for(const vertical of [false,true]){
      const span=vertical?height:width,cross=vertical?width:height
      const size=3*(span>>2)*cross
      if(!wasm.wire_ridges(ptr,data.byteLength,width,height,vertical,line,side,result,size))
        throw Error('Could not sample this photo.')
      const peaks=new Float32Array(wasm.memory.buffer,result,size)
      lines.push(...tracks(peaks,span,cross,vertical))
    }
    self.postMessage(lines.sort((a,b)=>b.score-a.score).slice(0,12))
  }catch(e){self.postMessage({error:e.message})}
}
