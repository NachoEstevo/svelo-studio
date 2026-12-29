import {originalDocument,availableAsset} from './original.js'
import {digest,fingerprint} from '../fingerprint.js'
import {check,maxBytes,maxLayers} from './document-layer.js'
import {splitMedia,restoreMedia} from './document-media.js'
import {checkImage} from './archive-image.js'
import {validatePaintSize} from './document-paint.js'
export {assetSize} from './archive-image.js'

const magic='SVCOMP01'
const headerSize=44,manifestLimit=4*1024*1024
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const damaged='This composition is incomplete or damaged.'
const checksums=new WeakMap()

// Hash a sequence of 8 MiB blocks to cap peak memory for large source files.
// Detach imported layers from the original File so moving that file later
// cannot silently change the open composition or break its next autosave.
async function readAsset(asset,detach,signal,onChunk,paint) {
  const step=8*1024*1024
  const hashes=new Uint8Array(Math.ceil(asset.size/step)*32)
  const parts=[]
  for(let offset=0;offset<asset.size;offset+=step){
    signal?.throwIfAborted()
    const bytes=await asset.slice(offset,offset+step).arrayBuffer()
    try{
      if(!offset){
        const size=checkImage(new Uint8Array(bytes),asset.type)
        if(paint)validatePaintSize(size)
      }
      hashes.set(await digest(bytes),32*(offset/step))
      onChunk(bytes.byteLength)
      if(detach)parts.push(new Blob([bytes]))
    }finally{bytes.transfer?.(0)}
  }
  signal?.throwIfAborted()
  const hash=await fingerprint(hashes)
  const blob=detach?new Blob(parts,{type:asset.type}):asset
  checksums.set(blob,hash)
  return {hash,blob}
}

// Reopening another revision often brings back the exact same developed
// RAW. Reuse immutable data to avoid decoding and rewriting it. The incoming
// block still gets a full checksum, even when we recognize its manifest.
async function reusableAsset(candidates,entry,signal) {
  for(const asset of candidates){
    if(asset.type!==entry.type||asset.size!==entry.size)continue
    if(typeof File!=='undefined'&&asset instanceof File)continue
    if(!checksums.has(asset)){
      try{await readAsset(asset,false,signal,()=>{})}
      catch{signal?.throwIfAborted();continue}
    }
    if(checksums.get(asset)===entry.hash)return asset
  }
}

function report(blobs,onProgress) {
  const total=blobs.reduce((sum,blob)=>sum+blob.size,0)
  let done=0
  return bytes=>{done+=bytes;onProgress?.(done/total)}
}

export async function packComposition(doc,{signal,onProgress}={}) {
  signal?.throwIfAborted()
  const {state,blobs}=splitMedia(await originalDocument(doc,signal))
  const assets=[],onChunk=report(blobs,onProgress)
  for(const [index,asset] of blobs.entries()){
    const paint=state.layers.some(l=>l.paint&&l.asset===index)
    const {hash}=await readAsset(asset,false,signal,onChunk,paint)
    assets.push({size:asset.size,type:asset.type,hash})
  }
  const bytes=encoder.encode(JSON.stringify({state,assets}))
  check(bytes.length<=manifestLimit,'The composition description exceeds 4 MiB.')
  const header=new Uint8Array(headerSize)
  header.set(encoder.encode(magic))
  new DataView(header.buffer).setUint32(8,bytes.length,true)
  header.set(await digest(bytes),12)
  signal?.throwIfAborted()
  return new Blob([header,bytes,...blobs],{type:'application/octet-stream'})
}

export async function readComposition(file,{signal,onProgress,reuse}={}) {
  signal?.throwIfAborted()
  check(file instanceof Blob&&file.size>=headerSize&&file.size<=headerSize+manifestLimit+maxBytes,damaged)
  const header=new Uint8Array(await file.slice(0,headerSize).arrayBuffer())
  check(header.length===headerSize&&encoder.encode(magic).every((x,i)=>x===header[i]),
    'Choose a .svelo-compose file saved with this version of Svelo.')
  const length=new DataView(header.buffer).getUint32(8,true)
  let offset=headerSize+length
  check(length<=manifestLimit&&offset<=file.size,damaged)
  const bytes=await file.slice(headerSize,offset).arrayBuffer()
  check((await digest(bytes)).every((x,i)=>x===header[12+i]),damaged)
  let manifest
  try{manifest=JSON.parse(decoder.decode(bytes))}
  catch{throw Error(damaged)}
  const {state,assets}=manifest||{}
  check(Array.isArray(assets)&&assets.length<=2*maxLayers,damaged)
  const blocks=assets.map(item=>{
    check(item&&Number.isInteger(item.size)&&item.size>0&&item.size<=256*1024*1024&&
      typeof item.type==='string'&&typeof item.hash==='string'&&/^[a-f0-9]{64}$/.test(item.hash),damaged)
    const start=offset
    offset+=item.size
    check(offset<=file.size,damaged)
    return file.slice(start,offset,item.type)
  })
  check(offset===file.size,damaged)
  // Validate the entire graph, types and aggregate limits before reading blobs.
  restoreMedia(state,blocks)
  const candidates=reuse?splitMedia(reuse).blobs.map(availableAsset).filter(Boolean):[]
  const blobs=[],onChunk=report(blocks,onProgress)
  for(const [index,block] of blocks.entries()){
    const paint=state.layers.some(l=>l.paint&&l.asset===index)
    const existing=await reusableAsset(candidates,assets[index],signal)
    const {hash,blob}=await readAsset(block,!existing,signal,onChunk,paint)
    check(hash===assets[index].hash,damaged)
    blobs.push(existing||blob)
  }
  signal?.throwIfAborted()
  return restoreMedia(state,blobs)
}
