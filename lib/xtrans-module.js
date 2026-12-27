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
