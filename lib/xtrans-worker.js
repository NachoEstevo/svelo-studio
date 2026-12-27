import {tileDecoder} from './xtrans-module.js'

let ready
self.onmessage = async ({data:{config,compiled,tile,buffer}}) => {
  try {
    if (config) {
      ready = tileDecoder(config,compiled)
      await ready
      return
    }
    const decoder=await ready
    const size=tile.w*tile.h*4
    decoder.data.set(buffer.subarray(0,size))
    decoder.process(tile)
    buffer.set(decoder.data.subarray(0,size))
    self.postMessage({tile,buffer},[buffer.buffer])
  } catch {
    self.postMessage({error:true})
    self.close()
  }
}
