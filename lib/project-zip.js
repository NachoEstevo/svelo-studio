import {crc32} from './crc32.js'

const u32max=0xffffffff
export const maxZipEntries=65534
export const zipChunkSize=1024*1024

// Each write must resolve before the next slice is read. Retain at most one
// payload chunk in JS while computing the CRC and copying it to local storage.
export async function checksum(blob,signal,write) {
  let crc=0
  signal?.throwIfAborted()
  for (let start=0;start<blob.size;start+=zipChunkSize) {
    const end=Math.min(start+zipChunkSize,blob.size)
    const bytes=new Uint8Array(await blob.slice(start,end).arrayBuffer())
    if (bytes.length!==end-start) throw Error('An exported photo could not be read completely.')
    signal?.throwIfAborted()
    crc=crc32(bytes,crc)
    if (write) await write(bytes,end)
    signal?.throwIfAborted()
  }
  return crc
}

function record(length) {
  const bytes=new Uint8Array(length)
  const view=new DataView(bytes.buffer)
  return {
    bytes,
    short:(offset,n)=>view.setUint16(offset,n,true),
    long:(offset,n)=>view.setUint32(offset,n,true),
    large:(offset,n)=>view.setBigUint64(offset,BigInt(n),true),
  }
}

// Each encoded photo fits a classic entry. Only the offset can require
// ZIP64, so the extra field contains exactly one 64-bit integer.
export function zipEntry(filename,size,offset,crc=0) {
  const name=new TextEncoder().encode(filename)
  if (!name.length||name.length>65535||/[\\/\0]/.test(filename)||filename==='.'||filename==='..')
    throw Error('Invalid ZIP file name.')
  if (!Number.isSafeInteger(size)||size<0||size>=u32max) throw Error('A single ZIP entry must be smaller than 4 GiB.')
  if (!Number.isSafeInteger(offset)||offset<0) throw Error('Invalid ZIP entry offset.')
  const extra=offset>=u32max?12:0
  const local=record(30+name.length), index=record(46+name.length+extra)
  const version=extra?45:20
  for (const header of [local,index]) {
    const base=header===index?6:4
    header.long(0,header===index?0x02014b50:0x04034b50)
    header.short(base,version)
    header.short(base+2,0x0800) // UTF-8 file names.
    header.short(base+8,33) // 1980-01-01.
    header.long(base+10,crc)
    header.long(base+14,size)
    header.long(base+18,size)
    header.short(base+22,name.length)
    header.bytes.set(name,header===index?46:30)
  }
  index.short(4,version)
  index.short(30,extra)
  index.long(42,Math.min(offset,u32max))
  if (extra) {
    const at=46+name.length
    index.short(at,1)
    index.short(at+2,8)
    index.large(at+4,offset)
  }
  const start=offset+local.bytes.length
  return {local:local.bytes,index:index.bytes,offset,start,end:start+size}
}

export function zipLength(offset,indexSize) {
  const standard=offset+indexSize+22
  return standard>=u32max?standard+76:standard
}

export function zipDirectory(entries) {
  if (!entries.length) throw Error('There are no completed photos.')
  if (entries.length>maxZipEntries) throw Error('A ZIP can contain at most 65,534 photos.')
  const index=entries.map(entry=>entry.index)
  const offset=entries.at(-1).end
  const length=index.reduce((n,bytes)=>n+bytes.length,0)
  if (zipLength(offset,length)>=u32max) {
    const large=record(76)
    large.long(0,0x06064b50)
    large.large(4,44)
    large.short(12,45)
    large.short(14,45)
    large.large(24,entries.length)
    large.large(32,entries.length)
    large.large(40,length)
    large.large(48,offset)
    large.long(56,0x07064b50)
    large.large(64,offset+length)
    large.long(72,1)
    index.push(large.bytes)
  }
  const end=record(22)
  end.long(0,0x06054b50)
  end.short(8,entries.length)
  end.short(10,entries.length)
  end.long(12,Math.min(length,u32max))
  end.long(16,Math.min(offset,u32max))
  return new Blob([...index,end.bytes])
}

// Legacy callers can still assemble a small archive from finished blobs.
export function zipPhotos(jobs) {
  const parts=[],entries=[]
  let offset=0
  for (const job of jobs) {
    const entry=zipEntry(job.name,job.blob.size,offset,job.crc)
    parts.push(entry.local,job.blob)
    entries.push(entry)
    offset=entry.end
  }
  const directory=zipDirectory(entries)
  if (offset+directory.size>=u32max) throw Error('Use local ZIP streaming for archives of 4 GiB or larger.')
  return new Blob([...parts,directory],{type:'application/zip'})
}
