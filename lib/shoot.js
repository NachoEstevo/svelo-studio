import {digest,fingerprintBlob} from './fingerprint.js'
import {packProject,readProject,indexedSidecarReader} from './project.js'
import {profileNeedsFile} from './local-profiles.js'

// A shoot is an indexed collection of sidecars. Each row refers to its
// unmodified project prefix followed by the LUT blocks that its reader needs.
// Original pixels and local camera profiles stay outside the file.
const magic='SVLSHO01'
const headerLength=44
const maxRows=2048,maxIndex=4*2**20,maxFile=256*2**20,maxHistory=96*2**20
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})

function check(ok,message='This shoot is incomplete or damaged.') {
  if (!ok) throw Error(message)
}

function checkSize(bytes,history) {
  check(bytes<=maxFile&&history<=maxHistory,'This shoot is too large. Save a smaller selection.')
}

export function packShoot(library,photos,options={}) {
  const rows=photos.map(({id,name,width,height,rating,data})=>({
    id,name,width,height,rating,data:data?{...data,history:data.history.slice()}:null,
  }))
  async function* sidecars() {
    for (const photo of rows) {
      options.signal?.throwIfAborted()
      yield await packProject(photo,await library.original(photo.id),true)
    }
  }
  return bundleSidecars(sidecars(),options)
}

export async function bundleSidecars(sidecars,{signal,onProgress}={}) {
  const parts=[],rows=[],indices=new Map()
  let bytes=headerLength,history=0
  function include(blob,hash) {
    const existing=indices.get(hash)
    if (existing!==undefined) return existing
    bytes+=blob.size
    checkSize(bytes,history)
    indices.set(hash,parts.length)
    return parts.push(blob)-1
  }
  for await (const sidecar of sidecars) {
    signal?.throwIfAborted()
    check(rows.length<maxRows,'Select up to 2,048 photos per shoot.')
    const {tables,original}=await readProject(sidecar)
    check(!original,'Choose sidecars to build a referenced shoot.')
    let start=sidecar.size-tables.reduce((sum,t)=>sum+t.data.byteLength,0)
    history+=start
    checkSize(bytes,history)
    const prefix=sidecar.slice(0,start)
    const row=[include(prefix,await fingerprintBlob(prefix))]
    for (const table of tables) {
      const end=start+table.data.byteLength
      row.push(include(sidecar.slice(start,end),table.hash))
      // The original Blob slice owns the samples from here on.
      table.data.buffer.transfer?.(0)
      start=end
    }
    rows.push(row)
    onProgress?.(rows.length)
  }
  signal?.throwIfAborted()
  check(rows.length,'Select photos to save a shoot.')
  const index=encoder.encode(JSON.stringify({rows,lengths:parts.map(p=>p.size)}))
  check(index.byteLength<=maxIndex,'Choose fewer photos to save this shoot.')
  checkSize(bytes+index.byteLength,history)
  const header=new Uint8Array(headerLength)
  header.set(encoder.encode(magic))
  new DataView(header.buffer).setUint32(8,index.byteLength,true)
  header.set(await digest(index),12)
  return new Blob([header,index,...parts],{type:'application/octet-stream'})
}

async function readIndex(file) {
  check(file.size>=headerLength)
  checkSize(file.size,0)
  const header=new Uint8Array(await file.slice(0,headerLength).arrayBuffer())
  check(decoder.decode(header.subarray(0,8))===magic,'Choose a Svelo shoot saved by a compatible version.')
  const size=new DataView(header.buffer).getUint32(8,true)
  let offset=headerLength+size
  check(size>0&&size<=maxIndex&&offset<=file.size)
  const bytes=await file.slice(headerLength,offset).arrayBuffer()
  check((await digest(bytes)).every((n,i)=>n===header[12+i]))
  const {rows,lengths}=JSON.parse(decoder.decode(bytes))
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=maxRows)
  check(Array.isArray(lengths)&&lengths.length>0&&lengths.length<=rows.length*82)
  const parts=lengths.map(length=>{
    check(Number.isSafeInteger(length)&&length>0&&offset+length<=file.size)
    offset+=length
    return file.slice(offset-length,offset)
  })
  check(offset===file.size)
  let history=0
  const used=new Set()
  for (const row of rows) {
    check(Array.isArray(row)&&row.length>0&&row.length<=82)
    for (const i of row) {
      check(Number.isInteger(i)&&i>=0&&i<parts.length)
      used.add(i)
    }
    history+=lengths[row[0]]
    checkSize(file.size,history)
  }
  check(used.size===parts.length)
  return {parts,rows}
}

export async function readShoot(file,{signal,onProgress}={}) {
  signal?.throwIfAborted()
  const {rows,parts}=await readIndex(file)
  const projects=[],sources=new Map(),profiles=new Map()
  const readSidecar=indexedSidecarReader()
  for (const row of rows) {
    signal?.throwIfAborted()
    const project=await readSidecar(row.map(i=>parts[i]))
    const {source}=project
    const item=sources.get(source.hash)??{size:source.size,names:new Set()}
    check(item.size===source.size)
    item.names.add(source.name)
    sources.set(source.hash,item)
    for (const {id,name} of project.profiles) {
      if (profileNeedsFile(project.data,id)) profiles.set(id,name)
    }
    projects.push(project)
    onProgress?.(projects.length,rows.length)
  }
  signal?.throwIfAborted()
  return {projects,sources,profiles}
}
