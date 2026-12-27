// A selection owns a short-lived worker. Release its fit and WASM heap
// together when the worker posts the finished matte.
export async function fitMatte(rgba,mask) {
  const res=await fetch(new URL('./color.wasm',import.meta.url))
  if(!res.ok)throw Error('The edge refinement engine could not load.')
  const {instance}=await WebAssembly.instantiate(await res.arrayBuffer())
  const wasm=instance.exports
  wasm.__wasm_call_ctors?.()
  const bytes=mask.byteLength
  if(mask.length*4!==rgba.length||!bytes)throw Error('The mask and edge guide must have the same size.')
  const ptr=wasm.blood_alloc(6*bytes,16)>>>0
  if(!ptr)throw Error('Not enough memory for edge refinement.')
  const memory=wasm.memory.buffer
  new Uint8Array(memory,ptr,bytes).set(rgba)
  new Float32Array(memory,ptr+bytes,mask.length).set(mask)
  if(!wasm.matte_fit(ptr,bytes,ptr+bytes,mask.length,ptr+2*bytes,rgba.length))throw Error('Invalid mask dimensions.')
  return new Float32Array(memory,ptr+2*bytes,rgba.length)
}
