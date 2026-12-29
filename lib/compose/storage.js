import {originalDocument} from './original.js'
import {check,maxBytes,maxLayers,snapshot} from './document-layer.js'
import {splitMedia,restoreMedia} from './document-media.js'

const database='svelo-compose'
const blockSize=16*1024*1024
const partKeys=key=>Array.isArray(key)?key:[key]
const stores=['documents','assets']
const conflict='This composition changed in another tab. Save a separate file before reopening it.'
const changed='The layers changed in another tab. Close this dialog and review the photo again before removing it.'
const missing='The photo is temporary or was removed in another tab. Download a composition to keep these layers.'

// Photos and layers have separate databases. Serialize the final existence
// check and write with removal in other tabs, without locking during editing.
function withPhoto(id,task) {
  return navigator.locks?navigator.locks.request(database+':'+id,task):task()
}

function connect() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(database,1)
    request.onupgradeneeded=()=>{
      for(const name of stores)request.result.createObjectStore(name)
    }
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>{
      request.onsuccess=()=>request.result.close()
      reject(Error('Close other Svelo tabs to finish opening Compose.'))
    }
    request.onsuccess=()=>{
      const db=request.result
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}

// Submit dependent requests synchronously in the success callback, including
// on WebKit. Only report a write as saved after the whole transaction commits.
function transact(db,id,mode,run) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode)
    const docs=tx.objectStore('documents')
    const request=docs.get(id)
    let failure,answer
    tx.onabort=()=>reject(failure||tx.error||Error('The composition could not be saved.'))
    tx.oncomplete=()=>resolve(answer)
    request.onsuccess=()=>{
      try {answer=run(request.result,docs,tx.objectStore('assets'))}
      catch(error){
        failure=error
        tx.abort()
      }
    }
  })
}

function erase(id,docs,assets) {
  docs.delete(id)
  // Array keys sort after string ids. Remove even orphaned blocks for this photo.
  assets.delete(IDBKeyRange.bound([id],[id,[]]))
}

export async function hasComposition(photoId) {
  const db=await connect()
  try{
    return await new Promise((resolve,reject)=>{
      const request=db.transaction('documents').objectStore('documents').getKey(photoId)
      request.onsuccess=()=>resolve(request.result!==undefined)
      request.onerror=()=>reject(request.error)
    })
  }finally{db.close()}
}

export async function compositionIds() {
  const db=await connect()
  try{
    return await new Promise((resolve,reject)=>{
      const request=db.transaction('documents').objectStore('documents').getAllKeys()
      request.onsuccess=()=>resolve(new Set(request.result))
      request.onerror=()=>reject(request.error)
    })
  }finally{db.close()}
}

function revisionOf(db,id) {
  return transact(db,id,'readonly',record=>record?.revision??null)
}

export async function compositionRevision(photoId) {
  const db=await connect()
  try{return await revisionOf(db,photoId)}
  finally{db.close()}
}

export async function removeComposition(photoId,{revision,removePhoto}={}) {
  return withPhoto(photoId,async()=>{
    const db=await connect()
    try{
      if(removePhoto){
        check(await revisionOf(db,photoId)===revision,changed)
        if(!await removePhoto())return false
      }
      await transact(db,photoId,'readwrite',(record,docs,assets)=>{
        // Also guard against older tabs that did not take the lock.
        if(removePhoto)check((record?.revision??null)===revision,changed)
        erase(photoId,docs,assets)
      })
      return true
    }finally{db.close()}
  })
}

async function load(db,id) {
  const result=await transact(db,id,'readonly',(record,_,assets)=>{
    if(!record)return
    check(record.version===1||record.version===2,'This local composition requires a different version of Svelo.')
    check(Array.isArray(record.keys)&&record.keys.length<=2*maxLayers&&typeof record.revision==='string')
    const seen=new Set()
    const requests=record.keys.map(key=>{
      const parts=partKeys(key)
      check(parts.length&&parts.length<=256*1024*1024/blockSize)
      check(!Array.isArray(key)||record.version===2)
      check(seen.size+parts.length<=2*maxLayers+maxBytes/blockSize)
      return parts.map(part=>{
        check(typeof part==='string'&&!seen.has(part))
        seen.add(part)
        return assets.get([id,part])
      })
    })
    return {record,requests}
  })
  const keys=new Map()
  if(!result)return {doc:null,keys}
  const {record,requests}=result
  let bytes=0
  const blobs=requests.map((list,i)=>{
    const type=list[0].result?.type
    const parts=list.map((req,j)=>{
      const data=req.result
      check(data?.bytes instanceof ArrayBuffer&&data.type===type,'A local layer is missing. Open a saved composition file.')
      if(list.length>1)check(j===list.length-1?data.bytes.byteLength<=blockSize:data.bytes.byteLength===blockSize)
      bytes+=data.bytes.byteLength
      check(bytes<=maxBytes)
      return data.bytes
    })
    const blob=new Blob(parts,{type})
    for(const part of parts)part.transfer?.(0)
    keys.set(blob,record.keys[i])
    return blob
  })
  return {doc:restoreMedia(record.state,blobs),revision:record.revision,keys}
}

export async function openComposition(photoId,hasStoredPhoto) {
  const db=await connect()
  let loaded
  try {loaded=await load(db,photoId)}
  catch(error){db.close();throw error}
  let {doc,revision,keys}=loaded
  let pending=Promise.resolve(),closed=false

  async function write(next) {
    const nextKeys=new Map(),insert=new Map()
    let record
    if(next){
      const {state,blobs}=splitMedia(next)
      // Blob writes can hang in WebKit. Read new sources before opening the
      // transaction. Changing a transform or selection only updates metadata.
      for(const blob of blobs){
        let key=keys.get(blob)
        if(!key){
          // One large PNG16 can exceed Chromium's per-record size cap.
          // Keep the parts and their metadata in the same transaction.
          const parts=[]
          for(let offset=0;offset<blob.size;offset+=blockSize){
            const part=crypto.randomUUID()
            const chunk=blob.size>blockSize?blob.slice(offset,offset+blockSize):blob
            insert.set(part,{bytes:await chunk.arrayBuffer(),type:blob.type})
            parts.push(part)
          }
          key=parts.length===1?parts[0]:parts
        }
        nextKeys.set(blob,key)
      }
      const ids=[...nextKeys.values()]
      record={version:ids.some(Array.isArray)?2:1,state,keys:ids,revision:crypto.randomUUID()}
    }
    await transact(db,photoId,'readwrite',(previous,docs,assets)=>{
      check(previous?.revision===revision,conflict)
      if(!next)return erase(photoId,docs,assets)
      for(const [blob,key] of keys)if(!nextKeys.has(blob)){
        for(const part of partKeys(key))assets.delete([photoId,part])
      }
      for(const [key,entry] of insert){
        assets.add(entry,[photoId,key])
        // IndexedDB has synchronously cloned the value. Release this copy
        // before waiting for disk, particularly for large developed RAWs.
        entry.bytes.transfer?.(0)
      }
      docs.put(record,photoId)
    })
    keys=nextKeys
    revision=record?.revision
    doc=next
  }

  function queue(next) {
    if(closed)return Promise.reject(Error('This composition is closed.'))
    const result=pending.then(async()=>{
      // Never hold the photo lock while a full RAW is rendering.
      const revision=next?snapshot(await originalDocument(next)):null
      return withPhoto(photoId,async()=>{
        if(revision&&hasStoredPhoto)check(await hasStoredPhoto(photoId),missing)
        await write(revision)
      })
    })
    pending=result.catch(()=>{})
    return result
  }

  return {
    get doc(){return doc},
    async save(next) {
      check(next,'Choose a composition to save.')
      return queue(snapshot(next))
    },
    remove:()=>queue(null),
    async close(){
      closed=true
      await pending
      db.close()
    }
  }
}
