import {openBatchFile} from './batch-file.js'
import {checksum,maxZipEntries,zipDirectory,zipEntry,zipLength,zipPhotos} from './project-zip.js'

const MiB=1048576
export const memoryZipLimit=256*MiB
const reserve=64*MiB
const folder='svelo-export-cache-v1'
const scratch=/^batch-(\d+)-[0-9a-f-]{36}$/

// A normal dialog close removes its own temporary files. A crash can leave
// a cache entry. Only collect abandoned Svelo sessions older than one day.
async function sweep(dir) {
  try {
    for await (const [name,handle] of dir.entries()) {
      const match=scratch.exec(name)
      if (!match||handle.kind!=='directory'||Number(match[1])>Date.now()-86400000) continue
      await navigator.locks?.request(name,{ifAvailable:true},lock=>{
        if (lock) return dir.removeEntry(name,{recursive:true})
      })
    }
  } catch { /* Cache maintenance is optional. */ }
}

async function available(storage) {
  try {
    const {usage,quota}=await storage.estimate()
    if (Number.isFinite(quota-usage)) return Math.max(0,Math.floor(quota-usage-reserve))
  } catch { /* Some browsers only report a quota error on write. */ }
  return Number.MAX_SAFE_INTEGER
}

function limitError(message) {
  const error=Error(message)
  error.name='BatchLimitError'
  return error
}

// Each successful entry is durable before the next source opens. Keep the
// small central index and file references. No completed photo needs to be
// recopied or re-encoded when a later job fails, stops or hits the quota.
export function createBatchArchive(storage=globalThis.navigator?.storage,memoryLimit=memoryZipLimit) {
  const entries=[]
  let root,dir,writer,unlock,attempted=false
  let indexSize=0,limit=memoryLimit
  const end=()=>entries.at(-1)?.end??0

  function finish() {
    writer?.stop()
    writer=null
  }

  async function remove() {
    finish()
    if (dir) await root.removeEntry(dir.name,{recursive:true}).catch(()=>{})
    unlock?.()
    dir=null
    entries.length=0
    indexSize=0
    limit=memoryLimit
  }

  async function begin() {
    if (!attempted) {
      attempted=true
      try {
        root=await (await storage.getDirectory()).getDirectoryHandle(folder,{create:true})
        await sweep(root)
        dir=await root.getDirectoryHandle('batch-'+Date.now()+'-'+crypto.randomUUID(),{create:true})
        const held=new Promise(resolve=>{unlock=resolve})
        navigator.locks?.request(dir.name,()=>held).catch(()=>{})
      } catch { /* A private window can expose the API and reject access. */ }
    }
    if (!dir) return
    try {
      limit=await available(storage)+end()
      if (!limit) throw Error('No browser storage available.')
      writer=await openBatchFile(dir)
    } catch {
      if (entries.length) throw limitError('The browser cannot extend this ZIP.')
      await remove()
    }
  }

  function check(name,size) {
    const item=zipEntry(name,size,end())
    const length=zipLength(item.end,indexSize+item.index.length)
    if (length>limit||entries.length>=maxZipEntries) {
      const message=entries.length>=maxZipEntries?'The ZIP reached 65,534 photos.':
        dir?'This ZIP reached the available browser storage limit.':
        'This browser can keep up to '+Math.round(limit/MiB)+' MiB per ZIP.'
      if (entries.length) throw limitError(message)
      throw Error(message+' Use a smaller long edge or export this photo individually.')
    }
    return item
  }

  async function add(job,blob,signal,progress) {
    signal.throwIfAborted()
    const item=check(job.name,blob.size)
    if (writer) {
      try {
        const {files,crc}=await writer.append(blob,item,signal,progress)
        new DataView(item.index.buffer).setUint32(16,crc,true)
        item.files=files
        job.blob=new Blob(files).slice(item.local.length,undefined,blob.type)
        job.crc=crc
      } catch (error) {
        if (signal.aborted) throw error
        if (entries.length) throw limitError('The browser stopped this ZIP write.')
        await remove()
        check(job.name,blob.size)
      }
    }
    if (!writer) {
      job.crc=await checksum(blob,signal)
      job.blob=blob
    }
    entries.push({...item,job})
    indexSize+=item.index.length
  }

  function download() {
    if (!dir) return zipPhotos(entries.map(item=>item.job))
    return new Blob([...entries.flatMap(item=>item.files),zipDirectory(entries)],{type:'application/zip'})
  }

  return {begin,check,add,finish,download,remove,
    get streaming(){return !!dir},get limit(){return limit},get count(){return entries.length}}
}
