import { saveToFolder } from './folder-output.js'
import { copySettings } from './edit-media.js'
import { exportSource } from './wide-raw.js'
import { releaseRawFrame } from './raw.js'
import { loadPhoto } from './library.js'
import { defaults, newEdits } from './settings.js'
import { dimensions } from '../render/geometry.js'
import { tagOutput } from '../render/metadata.js'
import { checksum } from './project-zip.js'

export function exportBase(value) {
  const stripped=value.replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g,'-').trim().replace(/^\.+|[. ]+$/g,'')
  const short=Array.from(stripped).slice(0,54).join('')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short)?'_'+short:short||'Photo'
}

export function exportNames(photos, pattern, format) {
  const emitted = new Set()
  const ext = format==='jpeg'?'jpg':format.replace('16','')
  return photos.map((photo,i)=>{
    const parts={name:photo.name.replace(/\.[^.]+$/,''),n:String(i+1).padStart(3,'0'),stars:photo.rating}
    const base=exportBase(pattern.replace(/\{(name|n|stars)\}/g,(_,key)=>parts[key]))
    let title=base
    for (let n=2;emitted.has(title.normalize().toLowerCase());n++) title=base+' ('+n+')'
    emitted.add(title.normalize().toLowerCase())
    return title+'.'+ext
  })
}

// Freeze the selected revision before the first asynchronous operation.
// A retry uses the same names, crop, masks and adjustments as the first pass.
export function batchJobs(photos, pattern, format) {
  const names=exportNames(photos,pattern,format)
  return photos.map((photo,i)=>{
    const data=photo.data||newEdits(photo.id)
    const settings=copySettings({...defaults(),...data.history[data.cursor].settings})
    return {photo,settings,name:names[i],status:'Waiting',progress:0}
  })
}

async function render(ctx,job,options,signal,onProgress) {
  // Decide ownership before awaiting. The selection may change mid-render.
  const borrowed=job.photo===ctx.photo&&!!ctx.fullSource
  const image=borrowed
    ?await ctx.fullSource(signal):await loadPhoto(ctx.library,job.photo,{signal})
  let source
  try {
    signal.throwIfAborted()
    source=await exportSource(image,{...options,signal},ctx.library,job.photo.id)
    const blob=await ctx.exportImage(source,job.settings,{...options,signal,onProgress})
    signal.throwIfAborted()
    return tagOutput(blob,options.ppi)
  } finally {
    if (!borrowed) releaseRawFrame(image)
    if (source!==image) releaseRawFrame(source)
  }
}

export async function runBatch(ctx,jobs,options,signal,update,archive,folder) {
  let limit=''
  if (archive) {
    try {await archive.begin()}
    catch (error) {
      if (error.name==='BatchLimitError') return {limit:error.message}
      throw error
    }
  }
  for (const job of jobs) {
    if (signal.aborted) break
    if (job.blob||job.saved) continue
    const progress=fraction=>{
      job.progress=fraction
      update(job)
    }
    job.status='Rendering'
    job.error=''
    progress(.01)
    try {
      // RGB TIFF has a known lower bound. Avoid developing a large RAW
      // merely to discover it belongs in the next archive.
      if (archive&&options.type==='image/tiff'&&job.photo.width&&job.photo.height) {
        const {width,height}=dimensions(job.photo.width,job.photo.height,job.settings)
        const scale=Math.min(1,(options.maxEdge||Infinity)/Math.max(width,height))
        archive.check(job.name,6*Math.max(1,Math.round(width*scale))*Math.max(1,Math.round(height*scale)))
      }
      const blob=await render(ctx,job,options,signal,x=>progress(.08+.8*x))
      job.status=folder?'Saving':'Packing'
      progress(.9)
      if (folder) {
        job.name=await saveToFolder(folder,job.name,blob,signal)
        job.saved=true
      } else if (archive) await archive.add(job,blob,signal,x=>progress(.9+.09*x))
      else {
        const crc=await checksum(blob,signal)
        signal.throwIfAborted()
        Object.assign(job,{blob,crc})
      }
      job.status=folder?'Saved':'Ready'
      progress(1)
    } catch (error) {
      if (error.name==='BatchLimitError') {
        job.status='Waiting'
        limit=error.message
        progress(0)
        break
      }
      job.status=signal.aborted?'Stopped':'Failed'
      job.error=signal.aborted?'':error.message
      progress(0)
    }
  }
  archive?.finish()
  return {limit}
}
