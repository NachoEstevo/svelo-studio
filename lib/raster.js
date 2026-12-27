import {readExif} from './exif.js'
import {resampleRaw} from './raw-upload.js'
import {p3ThumbnailToSRGB} from './display-rgb.js'

export async function isRaster16(blob) {
  const head=new Uint8Array(await blob.slice(0,25).arrayBuffer())
  if (head.length<4) return false
  const signature=new DataView(head.buffer).getUint32(0)
  if (signature===0x89504e47) return head[24]===16
  // Route TIFFs here even when the browser has an 8-bit fallback decoder.
  return [0x49492a00,0x4d4d002a,0x49492b00,0x4d4d002b].includes(signature)
}

export function rasterProxy(image,maxEdge) {
  const w=image.naturalWidth||image.width, h=image.naturalHeight||image.height
  const factor=maxEdge/Math.max(w,h)
  if (factor>=1) return image
  const width=Math.max(1,Math.round(w*factor)), height=Math.max(1,Math.round(h*factor))
  const raw16=new Uint16Array(width*height*4)
  resampleRaw(image,width,height,0,0,width,height,raw16)
  const {p3,colorSpace,hasAlpha}=image
  return {width,height,raw16,p3,colorSpace,hasAlpha,raster16:true}
}

function thumbnailFrame({width,height,pixels},wide) {
  if(wide) {
    // Some browsers accept a colorSpace option but ignore it. Never tag
    // unchanged P3 bytes as sRGB on those canvases.
    try {
      const frame=new ImageData(pixels,width,height,{colorSpace:'display-p3'})
      if(frame.colorSpace==='display-p3')return frame
    } catch(error) {
      if(!(error instanceof TypeError)&&error.name!=='NotSupportedError')throw error
    }
    p3ThumbnailToSRGB(pixels)
  }
  return new ImageData(pixels,width,height)
}

export async function decodeRaster16(file,process,{preview=false,signal}={}) {
  signal?.throwIfAborted()
  if (file.size>512*1024*1024) throw Error('16-bit originals must be 512 MiB or smaller.')
  const worker=new Worker(new URL('./raster-worker.js',import.meta.url),{type:'module'})
  let timer,abort
  try {
    const {image,thumb}=await new Promise((resolve,reject)=>{
      worker.onerror=()=>reject(Error('Could not start the local 16-bit decoder.'))
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      timer=setTimeout(()=>reject(Error('16-bit decoding timed out.')),120000)
      abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      worker.postMessage({file,preview})
    })
    if (process!=='auto16'&&process!==image.process)
      throw Error('The original color profile differs from the saved project.')
    const {width,height}=image
    const original={...image,naturalWidth:width,naturalHeight:height}
    if (!thumb) return original
    // Only the initial library thumbnail visits a browser canvas. The editor,
    // sampled windows and exporter consume the transferred Uint16Array.
    const canvas=document.createElement('canvas')
    canvas.width=thumb.width
    canvas.height=thumb.height
    const frame=thumbnailFrame(thumb,image.p3)
    const paint=canvas.getContext('2d',{colorSpace:frame.colorSpace||'srgb'})
    if (!paint) throw Error('Cannot create the 16-bit photo thumbnail.')
    paint.putImageData(frame,0,0)
    const rawInfo=await readExif(file)
    rawInfo.rasterColor=image.p3?'Display P3':image.assumed?'sRGB (assumed)':'sRGB'
    delete original.width
    delete original.height
    return Object.assign(canvas,original,{rawInfo})
  } finally {
    signal?.removeEventListener('abort',abort)
    clearTimeout(timer)
    worker.terminate()
  }
}
