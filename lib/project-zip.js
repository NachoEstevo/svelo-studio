import { crc32 } from './crc32.js'

// Images are already compressed. Store them as Blob parts and stream each
// entry through CRC32 to avoid allocating an array the size of the archive.
export async function checksum(blob, signal) {
  const reader = blob.stream().getReader()
  let crc = 0
  try {
    for (;;) {
      signal?.throwIfAborted()
      const {done,value} = await reader.read()
      if (done) return crc
      crc = crc32(value,crc)
    }
  } finally { reader.releaseLock() }
}

function record(length) {
  const bytes = new Uint8Array(length)
  const view = new DataView(bytes.buffer)
  return {
    bytes,
    short:(offset,n)=>view.setUint16(offset,n,true),
    long:(offset,n)=>view.setUint32(offset,n,true),
  }
}

function entry(job,offset,central) {
  const name = new TextEncoder().encode(job.name)
  const header = record((central?46:30) + name.length)
  const base = central ? 6 : 4
  header.long(0,central?0x02014b50:0x04034b50)
  header.short(base,20)
  header.short(base+2,0x0800) // UTF-8 file names
  header.short(base+8,33) // 1980-01-01
  header.long(base+10,job.crc)
  header.long(base+14,job.blob.size)
  header.long(base+18,job.blob.size)
  header.short(base+22,name.length)
  if (central) {
    header.short(4,20)
    header.long(42,offset)
  }
  header.bytes.set(name,central?46:30)
  return header.bytes
}

export function zipPhotos(jobs) {
  if (!jobs.length) throw Error('There are no completed photos.')
  const parts = [], index = []
  let offset=0, length=0
  for (const job of jobs) {
    const header = entry(job,offset,false)
    const directory = entry(job,offset,true)
    parts.push(header, job.blob)
    index.push(directory)
    offset += header.length + job.blob.size
    length += directory.length
  }
  if (offset+length+22>=0xffffffff || jobs.length>=65535) {
    throw Error('The ZIP exceeds 4 GiB or 65,534 photos. Save individual photos or export a smaller set.')
  }
  const end = record(22)
  end.long(0,0x06054b50)
  end.short(8,jobs.length)
  end.short(10,jobs.length)
  end.long(12,length)
  end.long(16,offset)
  return new Blob([...parts,...index,end.bytes],{type:'application/zip'})
}
