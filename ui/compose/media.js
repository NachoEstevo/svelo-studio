import {loadTypeface} from '../../lib/compose/fonts.js'
import {originalAsset,isDeveloping} from '../../lib/compose/original.js'
import {developLink} from '../../lib/compose/linked.js'
import {isShown} from '../../lib/compose/document-layer.js'
import {addLayer,createLayer} from '../../lib/compose/document.js'
import {assetSize} from '../../lib/compose/archive.js'
import {loadPhoto} from '../../lib/library.js'
import {releaseRawFrame} from '../../lib/raw.js'
import {exportSource} from '../../lib/wide-raw.js'
import {copySettings} from '../../lib/edit-media.js'
import {exifBlock} from '../../lib/exif.js'
import {tiffOrientation} from '../../lib/tiff-input.js'
import {defaults} from '../../lib/settings.js'
import {layerBounds} from '../../render/compose/index.js'
import {outputSize} from '../../render/compose/output.js'

export const imageTypes='image/jpeg,image/png,image/webp,image/avif'
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))

// Keep original files immutable. Only decoded working copies are downsampled.
export function release(source) {
  if(source?.close)source.close()
  else if(source instanceof HTMLCanvasElement)source.width=source.height=0
}

async function readImage(asset) {
  if(isDeveloping(asset))asset=await originalAsset(asset)
  if(asset.size>256*1024*1024)throw Error('Choose a layer smaller than 256 MiB.')
  try{return await createImageBitmap(asset,{imageOrientation:'from-image'})}
  catch{
    const img=new Image()
    img.src=URL.createObjectURL(asset)
    try{await img.decode();return img}
    catch{throw Error('This image could not be decoded in your browser.')}
    finally{URL.revokeObjectURL(img.src)}
  }
}

// WebKit can decode a large PNG synchronously on the calling thread even
// though createImageBitmap returns a promise. Keep this off the UI thread.
export async function decodeFrame(blob,{width,height},signal){
  signal.throwIfAborted()
  const worker=new Worker(new URL('../../render/raw-preview-worker.js',import.meta.url),{type:'module'})
  let stop
  try{
    return await new Promise(resolve=>{
      stop=()=>resolve(null)
      signal.addEventListener('abort',stop,{once:true})
      worker.onerror=worker.onmessageerror=stop
      worker.onmessage=({data})=>resolve(data)
      worker.postMessage({blob,width,height})
    })
  }finally{
    signal.removeEventListener('abort',stop)
    worker.terminate()
  }
}

const decodedSizes=new WeakMap()
const memoryError='These layers need too much memory. Hide unused layers or reduce the export size.'

function scaledSize({width,height},edge) {
  const scale=Math.min(1,edge/Math.max(width,height))
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
}

// A linked Develop master is already upright. Request its final preview
// dimensions during decoding, avoiding a full-size bitmap on the UI thread.
// External images must still honor EXIF orientation before resizing.
async function linkedPreview(asset,limit,signal){
  const blob=await originalAsset(asset,signal)
  const original=await assetSize(blob)
  const size=scaledSize(original,limit)
  const frame=await decodeFrame(blob,size,signal).catch(()=>null)
  if(signal.aborted)release(frame)
  signal.throwIfAborted()
  if(frame)decodedSizes.set(asset,original)
  return frame
}

async function decode(asset,limit,cached) {
  const shrinking=cached&&limit<Math.max(cached.width,cached.height)
  const source=shrinking?cached:await readImage(asset)
  if(!shrinking)decodedSizes.set(asset,{width:source.width,height:source.height})
  // Use the correctly oriented original dimensions to avoid rounding drift.
  const original=decodedSizes.get(asset)||source
  if(limit>=Math.max(original.width,original.height))return source
  const {width,height}=scaledSize(original,limit)
  try{
    try{return await createImageBitmap(source,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'})}
    catch{
      const canvas=document.createElement('canvas')
      canvas.width=width
      canvas.height=height
      const ctx=canvas.getContext('2d',{colorSpace:'display-p3'})
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(source,0,0,width,height)
      return canvas
    }
  }finally{if(!shrinking)release(source)}
}

export function discardUnused(sources,doc) {
  const keep=new Set(doc?.layers.flatMap(layer=>[layer.asset,layer.mask]))
  for(const [file,source] of sources){
    if(keep.has(file))continue
    release(source)
    sources.delete(file)
  }
}

// Quantize preview sizes so adding one layer doesn't force every other
// image to be decoded again. Recompute the budget from immutable originals
// on undo and reopen, counting a shared image or mask just once.
async function preflight(sizes,signal,full) {
  const frames=[]
  let pixels=0
  for(const [asset,edge] of sizes){
    signal.throwIfAborted()
    const original=decodedSizes.get(asset)||await assetSize(await originalAsset(asset,signal))
    const longest=Math.max(original.width,original.height)
    if(full){
      // EXIF can swap width and height without changing this area.
      const {width,height}=scaledSize(original,edge)
      pixels+=width*height
      if(pixels>128e6)throw Error(memoryError)
    }else frames.push(original)
    sizes.set(asset,full?Math.min(longest,edge):longest)
  }
  if(full)return Infinity
  for(const edge of [2560,1920,1440,1080,810,608]){
    let pixels=0
    for(const frame of frames){
      const {width,height}=scaledSize(frame,edge)
      pixels+=width*height
    }
    if(pixels<=36e6)return edge
  }
  return 512
}

export function seedSource(sources,layer,preview){
  decodedSizes.set(layer.asset,{width:layer.width,height:layer.height})
  sources.set(layer.asset,preview)
}

export async function prepare(sources,doc,signal,full=false,maxEdge=0) {
  const layers=doc.layers.filter((l,i,all)=>!full||isShown(l)&&
    (!l.clipTo||isShown(all[i-1])))
  // Text bounds affect masks and export tiles. Measure only after loading.
  await Promise.all(layers.filter(l=>l.type==='text').map(l=>loadTypeface(l.font)))
  signal.throwIfAborted()
  const {ratio}=outputSize(doc,maxEdge)
  const sizes=new Map()
  for(const layer of layers){
    // For smaller deliveries retain 1.5 source samples per output pixel.
    // A shared image may appear at different scales. Keep its largest use.
    if(!layer.asset&&!layer.mask)continue
    const {width,height}=layerBounds(layer)
    const edge=ratio===1?Infinity:Math.ceil(Math.max(width,height)*layer.scale*ratio*1.5)
    for(const asset of [layer.asset,layer.mask]){
      if(asset)sizes.set(asset,Math.max(sizes.get(asset)||1,edge))
    }
  }
  const preview=await preflight(sizes,signal,full)
  let pixels=0
  for(const [asset,edge] of sizes){
    const cached=sources.get(asset)
    const limit=Math.min(preview,edge)
    if(cached&&Math.max(cached.width,cached.height)===limit){
      pixels+=cached.width*cached.height
      continue
    }
    signal.throwIfAborted()
    if(isDeveloping(asset))await originalAsset(asset,signal)
    const linked=!full&&!cached&&edge>limit&&asset.type==='image/png'&&
      layers.some(layer=>layer.asset===asset&&layer.link)
    const frame=linked?await linkedPreview(asset,limit,signal):null
    const source=frame??await decode(asset,limit,cached)
    sources.set(asset,source)
    if(cached!==source)release(cached)
    pixels+=source.width*source.height
    if(full&&pixels>128e6)throw Error(memoryError)
  }
  signal.throwIfAborted()
}

// Render the selected Develop revision, including crop, masks and repairs.
// The original photo and Develop history stay in the library.
export async function developedAsset(ctx,photo,signal,onProgress,background=false) {
  const options={type:'image/png',maxEdge:0,signal,onProgress,background}
  const data=photo.data
  // Preserve high-depth Develop revisions in the immutable layer itself.
  // Later exports and portable projects cannot recover a quantized snapshot.
  if(['rgb16','p3-16','scene','p3'].includes(data?.process)){
    options.bitDepth=16
    options.colorSpace=data.process==='rgb16'?'srgb':'display-p3'
  }
  if(photo===ctx.photo)return ctx.exportPhoto(options)
  const settings=data?copySettings(data.history[data.cursor].settings):defaults()
  const raw=await loadPhoto(ctx.library,photo,{signal})
  let source
  try{
    source=await exportSource(raw,options,ctx.library,photo.id)
    return await ctx.exportImage(source,{...defaults(),...settings},options)
  }finally{
    releaseRawFrame(raw)
    if(source!==raw)releaseRawFrame(source)
  }
}

export async function developedLayer(ctx,photo,signal,onProgress,doc){
  const data=photo.data
  const settings=photo===ctx.photo?ctx.s:data?.history[data.cursor].settings
  const link=developLink(photo.id,settings)
  const asset=await developedAsset(ctx,photo,signal,onProgress)
  signal.throwIfAborted()
  return newImage(asset,photo.name,doc,link)
}

export async function newImage(asset,name,doc,link) {
  if(!imageTypes.split(',').includes(asset.type))throw Error('Choose JPEG, PNG, WebP or AVIF. Develop a RAW in the library first.')
  const encoded=await assetSize(asset)
  let decodeSize=asset.type!=='image/png'
  if(asset instanceof File){
    const bytes=await asset.arrayBuffer()
    // An eXIf chunk can transpose PNG pixels. Walk the chunk headers in
    // the existing file buffer and let the renderer's decoder apply it.
    const exif=!decodeSize&&exifBlock(new DataView(bytes))
    if(exif){
      try{decodeSize=tiffOrientation(new Uint8Array(bytes,...exif))>=5}
      catch{decodeSize=true}
    }
    asset=new Blob([bytes],{type:asset.type})
    bytes.transfer?.(0)
  }
  const src=decodeSize?await readImage(asset):encoded
  const {width,height}=src
  release(src)
  const scale=doc?Math.min(doc.width/width,doc.height/height):1
  return createLayer('image',{
    asset,...(link?{link}:{}),name:name.replace(/\.[^.]+$/,'').slice(0,256)||'Photo',width,height,
    x:(doc?.width||width)/2,y:(doc?.height||height)/2,scale
  })
}

export async function placeImages(s,files,signal) {
  let doc=s.doc
  for(const file of files){
    signal.throwIfAborted()
    doc=addLayer(doc,await newImage(file,file.name,doc))
    await frame()
  }
  return s.load(doc,files.length===1?'Place photo':'Place photos',signal)
}
