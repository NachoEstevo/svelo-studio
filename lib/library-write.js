import {sourceKey} from './library-shoot.js'
import {linkedCubes} from './library-cubes.js'
import {cubes} from '../engine/cube.js'

// Keep revision tokens separate from large edit histories. Older libraries
// have no tokens. The first edit checks that its photo still exists.
const prefix='photo-write:'
export const readRevisions=tx=>tx.objectStore('settings').getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'))

export function libraryWriter(db,records,warn) {
  const revisions=new Map(records.map(r=>[r.id,r.token]))
  return async function write(stores,changes,guard) {
    if (!db) return false
    const {id,action,photos}=guard??{}
    const linked=photos&&linkedCubes(photos)
    const token=action==='save'||action==='create'?crypto.getRandomValues(new Uint32Array(4)).join('-'):null
    const names=guard?[...new Set([...stores,'photos','settings'])]:stores
    if (linked?.size&&!names.includes('cubes')) names.push('cubes')
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(names,'readwrite')
        const store=name=>tx.objectStore(name)
        let failure
        const restored=[]
        function abort(error) {
          failure=error
          tx.abort()
        }
        tx.onabort=()=>reject(failure||tx.error)
        tx.oncomplete=()=>{
          if (token) revisions.set(id,token)
          if (action==='remove') revisions.delete(id)
          for (const cube of restored) cubes.set(cube.id,cube)
          resolve()
        }
        try {
          const verify=id&&action!=='create'
          // If deletion won the race, restore an archived copy together
          // with this edit. Check existence without copying a large LUT.
          if (linked?.size) {
            let pending=linked.size
            for (const cube of linked) {
              const request=store('cubes').count(cube.id)
              request.onsuccess=()=>{
                if (!request.result) {
                  const entry={...cube,archived:true}
                  try { store('cubes').add(entry) }
                  catch (error) { return abort(error) }
                  restored.push(entry)
                }
                pending--
                if (!pending&&!verify) tx.commit?.()
              }
            }
          }
          if (verify) {
            const links=guard.shared?store('settings').get(sourceKey(guard.shared)):null
            const version=store('settings').get(prefix+id)
            const key=store('photos').getKey(id)
            // Queue the snapshot immediately. At this point the transaction
            // sees the prior version, even when more edits arrive this turn.
            key.onsuccess=()=>{
              if (version.result?.token!==revisions.get(id)||!key.result&&!guard.allowMissing) {
                return abort(new DOMException('The photo changed in another tab.','PhotoConflictError'))
              }
              if (links) {
                const count=links.result
                if (!Number.isInteger(count)||count<1) return abort(Error('Missing original reference count.'))
                if (count===1) {
                  store('originals').delete(guard.shared)
                  store('settings').delete(sourceKey(guard.shared))
                } else store('settings').put(count-1,sourceKey(guard.shared))
              }
              tx.commit?.()
            }
          }
          changes(store)
          if (token) store('settings').put({id,token},prefix+id)
          if (action==='remove') store('settings').delete(prefix+id)
          if (!verify&&!linked?.size) tx.commit?.()
        } catch(error) { abort(error) }
      })
      return true
    } catch (error) {
      warn(error,guard)
      return false
    }
  }
}
