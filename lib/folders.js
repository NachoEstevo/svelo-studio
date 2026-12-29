import {fingerprintBlob} from './fingerprint.js'
import {isPhotoFile} from './photo-file.js'

const hidden=name=>name.startsWith('.')||name==='__MACOSX'
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
const fold=name=>name.normalize().toLowerCase()
const originals=new WeakMap()

async function collect(source,result,signal,onProgress) {
  const entries=[]
  let visited=0
  async function tick() {
    signal?.throwIfAborted()
    if (++visited%256===0) {
      onProgress?.('Scanning · '+visited+' items')
      await new Promise(resolve=>setTimeout(resolve,0))
      signal?.throwIfAborted()
    }
  }
  function add(file,path) {
    if (!file.size||!isPhotoFile(file)) result.skipped++
    else entries.push({file,path})
  }

  if (source.kind==='directory') {
    const queue=[{dir:source,prefix:''}]
    while (queue.length) {
      const {dir,prefix}=queue.pop()
      try {
        for await (const handle of dir.values()) {
          await tick()
          if (hidden(handle.name)) continue
          const path=prefix+handle.name
          if (handle.kind==='directory') queue.push({dir:handle,prefix:path+'/'})
          else if (!isPhotoFile(handle)) result.skipped++
          else {
            try { add(await handle.getFile(),path) }
            catch { result.unreadable++ }
          }
        }
      } catch (error) {
        signal?.throwIfAborted()
        if (dir===source) throw error
        result.unreadable++
      }
    }
  } else {
    for (const file of source) {
      await tick()
      const relative=file.webkitRelativePath||''
      const path=relative.slice(relative.indexOf('/')+1)||file.name
      if (!path.split('/').some(hidden)) add(file,path)
    }
  }
  return entries.sort((a,b)=>collator.compare(a.path,b.path))
}

// Compare every byte of possible duplicates. Hash in fixed blocks so a RAW
// comparison never needs another full-size ArrayBuffer for Web Crypto.
async function identity(file,signal) {
  const block=8*1024*1024
  let key=file.size+'-'
  for (let start=0;start<file.size;start+=block) {
    signal?.throwIfAborted()
    key+=await fingerprintBlob(file.slice(start,start+block))
  }
  return key
}

export async function scanFolder(source,library,{signal,onProgress}={}) {
  signal?.throwIfAborted()
  const result={items:[],existingIds:[],skipped:0,unreadable:0,unchecked:0,existing:0,duplicates:0}
  const entries=await collect(source,result,signal,onProgress)
  signal?.throwIfAborted()
  if (!globalThis.crypto?.subtle) return {...result,items:entries,unchecked:entries.length}

  // Rule out unique sizes without opening any originals. For older library
  // records that have no size, narrow the search by filename first.
  const sizes=new Set(),compare=new Set(),names=new Set()
  for (const {file} of entries) {
    names.add(fold(file.name))
    if (sizes.has(file.size)) compare.add(file.size)
    sizes.add(file.size)
  }
  const existing=new Map(),seen=new Set()
  const candidates=library.photos.filter(photo=>!photo.demo&&
    (photo.originalSize==null?names.has(fold(photo.name)):sizes.has(photo.originalSize)))
  for (const [i,photo] of candidates.entries()) {
    signal?.throwIfAborted()
    onProgress?.('Checking library · '+(i+1)+' / '+candidates.length)
    try {
      let known=originals.get(photo)
      if (!known) {
        const file=await library.original(photo.id)
        if (!sizes.has(file.size)) continue
        known={size:file.size,key:await identity(file,signal)}
        originals.set(photo,known)
      }
      compare.add(known.size)
      if (!existing.has(known.key)) existing.set(known.key,photo.id)
    } catch {
      signal?.throwIfAborted()
      result.unchecked++
    }
  }
  for (const [i,entry] of entries.entries()) {
    signal?.throwIfAborted()
    if (compare.has(entry.file.size)) {
      onProgress?.('Checking photos · '+(i+1)+' / '+entries.length)
      try {
        const key=await identity(entry.file,signal)
        if (existing.has(key)) {
          result.existing++
          if (!seen.has(key)) result.existingIds.push(existing.get(key))
          seen.add(key)
          continue
        }
        if (seen.has(key)) {result.duplicates++;continue}
        seen.add(key)
      } catch {
        signal?.throwIfAborted()
        result.unreadable++
        continue
      }
    }
    result.items.push(entry)
  }
  signal?.throwIfAborted()
  return result
}
