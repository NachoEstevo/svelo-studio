import {checksum,zipChunkSize} from './project-zip.js'

// Keep both temporary extents and in-flight writes bounded. In private
// windows even an origin-private file can be backed by volatile storage.
const extent=128*zipChunkSize
let dir,active

async function append({blob,entry}) {
  const handles=[]
  async function openPart() {
    const name=entry.offset+'-'+handles.length
    const handle=await dir.getFileHandle(name,{create:true})
    handles.push(handle)
    return handle.createWritable()
  }

  active=new AbortController()
  let first,current
  try {
    first=current=await openPart()
    await first.write(entry.local)
    const crc=await checksum(blob,active.signal,async (bytes,done)=>{
      const start=done-bytes.length
      if (start&&start%extent===0) {
        if (current!==first) await current.close()
        current=await openPart()
      }
      await current.write(bytes)
      self.postMessage({progress:done/blob.size})
    })
    if (current!==first) await current.close()
    // Backpatch the local CRC without rereading the photo. This keeps the
    // store-only archive readable by tools without data descriptor support.
    const patch=new Uint8Array(4)
    new DataView(patch.buffer).setUint32(0,crc,true)
    await first.write({type:'write',position:14,data:patch})
    await first.close()
    active.signal.throwIfAborted()
    const files=await Promise.all(handles.map(handle=>handle.getFile()))
    if (files.reduce((total,file)=>total+file.size,0)!==entry.local.length+blob.size)
      throw Error('The temporary ZIP entry is incomplete.')
    return {files,crc}
  } catch (error) {
    await Promise.allSettled([first?.abort(),current!==first&&current?.abort()])
    await Promise.allSettled(handles.map(handle=>dir.removeEntry(handle.name)))
    throw error
  }
}

self.onmessage=async ({data})=>{
  if (data.cancel) return active?.abort()
  try {
    if (data.dir) {
      dir=data.dir
      const probe=await dir.getFileHandle('probe',{create:true})
      const writer=await probe.createWritable()
      await writer.abort()
      await dir.removeEntry(probe.name)
      self.postMessage({})
    } else self.postMessage(await append(data))
  } catch (error) {
    self.postMessage({error:error.message||'Could not write this ZIP.',name:error.name})
  } finally {active=null}
}
