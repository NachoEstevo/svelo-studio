import { exportSource } from './wide-raw.js'
import { loadPhoto } from './library.js'
import { defaults, newEdits } from './settings.js'
import { tagOutput } from '../render/metadata.js'
import { checksum } from './project-zip.js'

function clean(value) {
  const stripped=value.replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g,'-').trim().replace(/^\.+|[. ]+$/g,'')
  const short=Array.from(stripped).slice(0,54).join('')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short)?'_'+short:short||'Photo'
}

export function exportNames(photos, pattern, format) {
  const emitted = new Set()
  const ext = format==='jpeg'?'jpg':format.replace('16','')
  return photos.map((photo,i)=>{
    const parts={name:photo.name.replace(/\.[^.]+$/,''),n:String(i+1).padStart(3,'0'),stars:photo.rating}
    const base=clean(pattern.replace(/\{(name|n|stars)\}/g,(_,key)=>parts[key]))
    let title=base
    for (let n=2;emitted.has(title.normalize().toLowerCase());n++) title=base+' ('+n+')'
    emitted.add(title.normalize().toLowerCase())
    return title+'.'+ext
  })
}

// The queue owns encoded results only. Process one source at a time and let
// callers resume failed or cancelled items without encoding successes again.
export function batchJobs(photos, pattern, format) {
  const names=exportNames(photos,pattern,format)
  return photos.map((photo,i)=>{
    const data=photo.data||newEdits(photo.id)
    const settings=structuredClone({...defaults(),...data.history[data.cursor].settings})
    return {photo,settings,name:names[i],status:'Waiting',progress:0}
  })
}

async function render(ctx,job,options,signal,onProgress) {
  const image=job.photo===ctx.photo&&ctx.fullSource
    ?await ctx.fullSource(signal):await loadPhoto(ctx.library,job.photo,{signal})
  signal.throwIfAborted()
  const source=await exportSource(image,{...options,signal},ctx.library,job.photo.id)
  const blob=await ctx.exportImage(source,job.settings,{...options,signal,onProgress})
  signal.throwIfAborted()
  return tagOutput(blob,options.ppi)
}

export async function runBatch(ctx,jobs,options,signal,update) {
  for (const job of jobs) {
    if (signal.aborted) break
    if (job.blob) continue
    const progress = fraction=>{
      job.progress=fraction
      update(job)
    }
    job.status='Rendering'
    job.error=''
    progress(.01)
    try {
      const blob=await render(ctx,job,options,signal,x=>progress(.08+.8*x))
      job.status='Packing'
      progress(.9)
      const crc=await checksum(blob,signal)
      signal.throwIfAborted()
      Object.assign(job,{blob,crc,status:'Ready'})
      progress(1)
    } catch (error) {
      job.status=signal.aborted?'Stopped':'Failed'
      job.error=signal.aborted?'':error.message
      progress(0)
    }
  }
}
