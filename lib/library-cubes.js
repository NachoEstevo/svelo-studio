import {cubes} from '../engine/cube.js'

// Capture the tables this tab is reusing before another tab can remove
// them. Newly imported tables already travel in the photo transaction.
export function linkedCubes(photos) {
  const linked=new Set()
  for (const photo of photos) {
    for (const {settings} of photo.data?.history??[]) {
      const cube=settings?.lutId&&cubes.get(settings.lutId)
      if (cube) linked.add(cube)
    }
  }
  return linked
}

// The dialog sees only this tab's photos. Check durable undo and redo in
// the same transaction as deletion, so a simultaneous edit cannot slip in.
// Walk one record at a time and only when an unused LUT is being removed.
export function removeUnusedCube(db,cube) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['photos','cubes'],'readwrite')
    const tables=tx.objectStore('cubes')
    let archived
    tx.oncomplete=()=>resolve(archived)
    tx.onabort=()=>reject(Error('Could not remove the LUT from this browser.'))
    const cursor=tx.objectStore('photos').openCursor()
    cursor.onsuccess=()=>{
      const row=cursor.result
      if (!row) {
        tables.delete(cube.id)
        tx.commit?.()
        return
      }
      if (!row.value.data?.history.some(step=>step.settings?.lutId===cube.id)) return row.continue()
      const current=tables.get(cube.id)
      current.onsuccess=()=>{
        archived={...(current.result??cube),archived:true}
        tables.put(archived)
        tx.commit?.()
      }
    }
  })
}
