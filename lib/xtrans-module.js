import factory from '../assets/raw/xtrans/decoder.js'

// Dedicated workers receive the same compiled code via structured clone.
// Each still owns its heap, scratch buffers and LibRaw state.
export function instantiate(compiled) {
  return factory({
    instantiateWasm(imports,ready) {
      ready(new WebAssembly.Instance(compiled,imports),compiled)
    },
  })
}

export async function tileDecoder(config,compiled) {
  const mod=await instantiate(compiled)
  mod.HEAPU8.set(config,mod._config_ptr())
  const start=mod._start_tile()/2
  if(!start)throw Error('Insufficient tile memory.')
  return {
    data:mod.HEAPU16.subarray(start,start+528*528*4),
    process({w,h,y,x}) {
      if(!mod._process_tile(w,h,y,x))throw Error('Invalid X-Trans tile.')
    },
    dispose(){mod._close_raw()},
  }
}
