// Stage one original at a time under an isolated import ID. Only the final
// transaction makes photos visible. A Web Lock distinguishes an interrupted
// writer from an active second tab. Inspect media keys directly on reopen.
// Interrupted WebKit commits can lose a deleted marker before publishing rows.
const prefix='pending-shoot:'
export const sourceKey=id=>'shoot-source:'+id
const photoId=(token,index)=>'shoot-'+token+'-'+index
const lockName=(db,token)=>'svelo:'+db.name+':'+prefix+token
const limit=128*2**20
const full='Could not save this shoot. Free browser storage and try again.'

export const shootOriginals=tx=>tx.objectStore('originals').getAllKeys(IDBKeyRange.bound('shoot-','shoot-\uffff'))

function discard(db,ids) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['photos','originals','settings'],'readwrite')
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error)
    // Recheck under the lock. A different tab may have just committed the
    // shoot, or deleted only the first of several copies of an original.
    for (const id of ids) {
      const links=tx.objectStore('settings').get(sourceKey(id))
      const exists=tx.objectStore('photos').getKey(id)
      exists.onsuccess=()=>{
        if (!exists.result&&!links.result) tx.objectStore('originals').delete(id)
      }
    }
  })
}

export async function recoverShoots(db,ids,records) {
  if (!navigator.locks) return
  const referenced=new Set(records.map(p=>p.originalId??p.id))
  const groups=new Map()
  for (const id of ids) {
    if (referenced.has(id)) continue
    const token=/^shoot-([a-f0-9-]{36})-\d+$/.exec(id)?.[1]
    if (!token) continue
    if (!groups.has(token)) groups.set(token,[])
    groups.get(token).push(id)
  }
  for (const [token,orphans] of groups) {
    await navigator.locks.request(lockName(db,token),{ifAvailable:true},async lock=>{
      if (lock) await discard(db,orphans)
    }).catch(()=>{}) // Retry a failed cleanup on a later open.
  }
}

export async function addShoot({db,write,metadata,release,prepare,projects,firstOrder},{signal,onProgress}={}) {
  if (!db) throw Error('Open this shoot in a browser with local storage enabled.')
  const token=crypto.randomUUID()
  const unique=new Map(projects.map(({source})=>[source.hash,source.size]))
  const total=Array.from(unique.values()).reduce((a,b)=>a+b,0)
  const rows=[],tables=[],profiles=new Map(),sources=new Map()
  async function run(staging) {
    if (!staging&&total>limit) throw Error('This browser can open up to 128 MiB of distinct originals per shoot. Try a smaller selection.')
    let committed=false
    try {
      for (const [i,project] of projects.entries()) {
        signal?.throwIfAborted()
        const id=photoId(token,i)
        const entry=await prepare(project,id)
        const {photo,small,bytes}=entry
        rows.push({photo,small})
        photo.order=firstOrder+i
        signal?.throwIfAborted()
        if (!small||!bytes) throw Error(full)
        for (const item of entry.profiles) profiles.set(item.id,item)
        tables.push(...entry.tables)
        const {hash}=project.source
        const existing=sources.get(hash)
        if (existing) {
          existing.count++
          photo.originalId=existing.id
          photo.originalType=bytes.type
          existing.photo.originalId=existing.id
        } else {
          sources.set(hash,{id,photo,count:1,bytes:staging?null:bytes})
          if (staging&&!await write(['originals'],store=>store('originals').add(bytes,id))) throw Error(full)
        }
        if (staging||existing) bytes.bytes.transfer?.(0)
        onProgress?.(i+1,projects.length)
      }
      signal?.throwIfAborted()
      onProgress?.(projects.length,projects.length,'commit')
      signal?.throwIfAborted()
      const photos=rows.map(r=>r.photo)
      const saved=await write(['photos','originals','thumbs','settings','cubes'],store=>{
        for (const {photo,small} of rows) {
          store('photos').add(metadata(photo))
          store('thumbs').add(small,photo.id)
        }
        for (const {id,count,bytes} of sources.values()) {
          if (bytes) store('originals').add(bytes,id)
          if (count>1) store('settings').add(count,sourceKey(id))
        }
        for (const table of tables) store('cubes').add(table)
        for (const item of profiles.values()) store('settings').put(item,'dcp:'+item.id)
      },{action:'shoot',photos})
      if (!saved) throw Error(full)
      committed=true
      return {photos,tables,profiles}
    } finally {
      if (!committed) {
        rows.forEach(({photo})=>release(photo))
        if (staging) await discard(db,Array.from(sources.values(),s=>s.id)).catch(()=>{})
      }
    }
  }
  return navigator.locks?navigator.locks.request(lockName(db,token),()=>run(true)):run(false)
}
