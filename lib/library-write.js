// Keep revision tokens separate from large edit histories. Older libraries
// have no tokens. The first edit checks that its photo still exists.
const prefix='photo-write:'
export const readRevisions=tx=>tx.objectStore('settings').getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'))

export function libraryWriter(db,records,warn) {
  const revisions=new Map(records.map(r=>[r.id,r.token]))
  return async function write(stores,changes,guard) {
    if (!db) return false
    const {id,action}=guard??{}
    const token=action==='save'||action==='create'?crypto.getRandomValues(new Uint32Array(4)).join('-'):null
    const names=guard?[...new Set([...stores,'photos','settings'])]:stores
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(names,'readwrite')
        const store=name=>tx.objectStore(name)
        let failure
        function abort(error) {
          failure=error
          tx.abort()
        }
        tx.onabort=()=>reject(failure||tx.error)
        tx.oncomplete=()=>{
          if (token) revisions.set(id,token)
          if (action==='remove') revisions.delete(id)
          resolve()
        }
        try {
          const verify=guard&&action!=='create'
          if (verify) {
            const version=store('settings').get(prefix+id)
            const key=store('photos').getKey(id)
            // Queue the snapshot immediately. At this point the transaction
            // sees the prior version, even when more edits arrive this turn.
            key.onsuccess=()=>{
              if (version.result?.token!==revisions.get(id)||!key.result&&!guard.allowMissing) {
                return abort(new DOMException('The photo changed in another tab.','PhotoConflictError'))
              }
              tx.commit?.()
            }
          }
          changes(store)
          if (token) store('settings').put({id,token},prefix+id)
          if (action==='remove') store('settings').delete(prefix+id)
          if (!verify) tx.commit?.()
        } catch(error) { abort(error) }
      })
      return true
    } catch (error) {
      warn(error,guard)
      return false
    }
  }
}
