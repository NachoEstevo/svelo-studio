import {assetSize} from '../../lib/compose/archive-image.js'
import {isRaster16} from '../../lib/raster.js'
import {decodePng16} from '../../lib/png-input.js'
import {hasP3Profile} from '../../lib/p3-input.js'

async function decode8(asset,size){
  const colorSpace=await hasP3Profile(asset)?'display-p3':'srgb'
  const bitmap=await createImageBitmap(asset,{imageOrientation:'from-image'})
  const {width,height}=bitmap
  let canvas
  try{
    if(width*height!==size.width*size.height)throw Error('The browser resized an original layer during decoding.')
    canvas=new OffscreenCanvas(width,height)
    const ctx=canvas.getContext('2d',{willReadFrequently:true,colorSpace})
    if(!ctx)throw Error('Could not read this image at its original dimensions.')
    ctx.drawImage(bitmap,0,0)
    const frame=ctx.getImageData(0,0,width,height,{colorSpace})
    if(colorSpace==='display-p3'&&frame.colorSpace!==colorSpace)throw Error('Display P3 decoding is unavailable.')
    if(ctx.isContextLost?.())throw Error('Insufficient memory to decode this image.')
    return {width,height,pixels:frame.data,colorSpace,max:255}
  }finally{
    bitmap.close()
    if(canvas)canvas.width=0
  }
}

export async function loadSources(assets,progress){
  // Budget the original frames before allocating any full-size raster. The
  // same encoded image can be referenced by several layers or masks.
  const plan=[],sources=new Map()
  let bytes=0
  for(const asset of assets){
    const size=await assetSize(asset)
    const deep=await isRaster16(asset)
    bytes+=size.width*size.height*(deep?8:4)
    if(bytes>512*1024*1024)throw Error('The 16-bit export needs more than 512 MiB of source pixels. Hide unused layers.')
    plan.push({asset,size,deep})
  }
  for(const {asset,size,deep} of plan){
    if(deep){
      // Never retry a corrupt or unsupported 16-bit image through Canvas.
      const bytes=new Uint8Array(await asset.arrayBuffer())
      const {width,height,raw16,colorSpace}=await decodePng16(bytes)
      sources.set(asset,{width,height,pixels:raw16,colorSpace,max:65535})
      bytes.buffer.transfer?.(0)
    }else sources.set(asset,await decode8(asset,size))
    progress?.(sources.size/plan.length)
  }
  return sources
}
