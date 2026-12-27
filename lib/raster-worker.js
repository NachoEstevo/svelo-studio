import {decodePng16} from './png-input.js'
import {decodeTiff16} from './tiff-input.js'
import {rasterProxy} from './raster.js'

self.onmessage=async ({data:{file,preview}})=>{
  try {
    const bytes=new Uint8Array(await file.arrayBuffer())
    const image=await (bytes[0]===137?decodePng16(bytes):decodeTiff16(bytes))
    image.raster16=true
    image.p3=image.colorSpace==='display-p3'
    image.process=image.p3?'p3-16':'rgb16'
    const transfer=[image.raw16.buffer]
    let thumb
    if (preview) {
      const proxy=rasterProxy(image,2560)
      if (proxy!==image) {
        image.rasterProxy=proxy
        transfer.push(proxy.raw16.buffer)
      }
      const small=rasterProxy(proxy,600)
      const pixels=new Uint8ClampedArray(small.raw16.length)
      for (let i=0;i<pixels.length;i++) pixels[i]=small.raw16[i]/257
      thumb={width:small.width,height:small.height,pixels}
      transfer.push(pixels.buffer)
    }
    self.postMessage({image,thumb},transfer)
  } catch (error) {
    self.postMessage({error:error.message||'Could not decode this 16-bit image.'})
  }
}
