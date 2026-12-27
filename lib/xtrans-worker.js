import {instantiate} from './xtrans-module.js'

let ready
async function initialize(config,compiled) {
  const mod = await instantiate(compiled)
  mod.HEAPU8.set(config,mod._config_ptr())
  const start = mod._start_tile()/2
  if (!start) throw Error('Insufficient tile memory.')
  return {mod,start}
}

self.onmessage = async ({data:{config,compiled,tile,buffer}}) => {
  try {
    if (config) {
      ready = initialize(config,compiled)
      await ready
      return
    }
    const {mod,start} = await ready
    const {w,h,y,x} = tile
    mod.HEAPU16.set(buffer.subarray(0,w*h*4),start)
    if (!mod._process_tile(w,h,y,x)) throw Error('Invalid X-Trans tile.')
    buffer.set(mod.HEAPU16.subarray(start,start+w*h*4))
    self.postMessage({tile,buffer},[buffer.buffer])
  } catch {
    self.postMessage({error:true})
    self.close()
  }
}
