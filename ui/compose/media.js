import {addLayer,createLayer} from '../../lib/compose/document.js'
import {assetSize} from '../../lib/compose/archive.js'
import {loadPhoto} from '../../lib/library.js'
import {releaseRawFrame} from '../../lib/raw.js'
import {exportSource} from '../../lib/wide-raw.js'
import {copySettings} from '../../lib/edit-media.js'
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

const decodedSizes=new WeakMap()
async function decode(asset,limit,cached) {
  const shrinking=cached&&limit<Math.max(cached.width,cached.height)
  const source=shrinking?cached:await readImage(asset)
  if(!shrinking)decodedSizes.set(asset,{width:source.width,height:source.height})
  // Use the correctly oriented original dimensions to avoid rounding drift.
  const original=decodedSizes.get(asset)||source
  const scale=limit/Math.max(original.width,original.height)
  if(scale>=1)return source
  const width=Math.max(1,Math.round(original.width*scale)),height=Math.max(1,Math.round(original.height*scale))
  try{
    try{return await createImageBitmap(source,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'})}
    catch{
      const canvas=document.createElement('canvas')
      canvas.width=width
      canvas.height=height
      const ctx=canvas.getContext('2d')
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
async function previewLimit(sizes,signal) {
  const frames=[]
  for(const asset of sizes.keys()){
    signal.throwIfAborted()
    const {width,height}=decodedSizes.get(asset)||await assetSize(asset)
    frames.push([width,height])
    sizes.set(asset,Math.max(width,height))
  }
  for(const edge of [2560,1920,1440,1080,810,608]){
    let pixels=0
    for(const [width,height] of frames){
      const scale=Math.min(1,edge/Math.max(width,height))
      pixels+=Math.max(1,Math.round(width*scale))*Math.max(1,Math.round(height*scale))
    }
    if(pixels<=36e6)return edge
  }
  return 512
}

export async function prepare(sources,doc,signal,full=false,maxEdge=0) {
  const layers=doc.layers.filter(l=>!full||l.visible&&l.opacity>0)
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
  const preview=full?Infinity:await previewLimit(sizes,signal)
  let pixels=0
  for(const [asset,edge] of sizes){
    const cached=sources.get(asset)
    const limit=Math.min(preview,edge)
    if(cached&&(full||Math.max(cached.width,cached.height)===limit))continue
    signal.throwIfAborted()
    const source=await decode(asset,limit,cached)
    sources.set(asset,source)
    if(cached!==source)release(cached)
    pixels+=source.width*source.height
    if(full&&pixels>128e6)throw Error('These layers need too much memory. Hide unused layers or reduce the export size.')
  }
  signal.throwIfAborted()
}

// Render the selected Develop revision, including crop, masks and repairs.
// The original photo and Develop history stay in the library.
export async function developedAsset(ctx,photo,signal,onProgress) {
  const options={type:'image/png',maxEdge:0,signal,onProgress}
  if(photo===ctx.photo)return ctx.exportPhoto(options)
  const data=photo.data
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

export async function newImage(asset,name,doc) {
  if(!imageTypes.split(',').includes(asset.type))throw Error('Choose JPEG, PNG, WebP or AVIF. Develop a RAW in the library first.')
  const encoded=await assetSize(asset)
  if(asset instanceof File)asset=new Blob([await asset.arrayBuffer()],{type:asset.type})
  const src=asset.type==='image/png'?encoded:await readImage(asset)
  const {width,height}=src
  release(src)
  const scale=doc?Math.min(doc.width/width,doc.height/height):1
  return createLayer('image',{
    asset,name:name.replace(/\.[^.]+$/,'').slice(0,256)||'Photo',width,height,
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
