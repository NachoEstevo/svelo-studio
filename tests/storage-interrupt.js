import {openLibrary} from '../lib/library.js'
import {newEdits,record} from '../lib/settings.js'
import {packProject,readProject,restoreProject} from '../lib/project.js'
import {cubes} from '../engine/cube.js'

const log=message=>document.querySelector('pre').textContent+=message+'\n'
function check(condition,label) {
  if (!condition) throw Error(label)
}

async function child(frame) {
  const {name,operation,when}=frame.dataset
  check(/^svelo-interrupt-test-[0-9a-f-]{36}$/.test(name),'Isolated database required')
  const library=await openLibrary(undefined,name)
  const photo=library.photos.at(-1)
  const end=frame.finish
  if (when==='queued') {
    const proto=IDBObjectStore.prototype
    const method={edit:'put',recovery:'put',remove:'delete',restore:'add'}[operation]
    const fn=proto[method]
    proto[method]=function(...args) {
      const result=fn.apply(this,args)
      if (this.name===(operation==='recovery'?'settings':'photos')) end()
      return result
    }
  } else if (when==='submitted') {
    const proto=IDBTransaction.prototype
    const commit=proto.commit
    proto.commit=function() {
      commit?.call(this)
      if (this.mode==='readwrite') end()
    }
  }
  if (operation==='edit') {
    photo.rating=5
    record(photo.data,{...photo.data.history[0].settings,exposure:1},'New exposure')
    check(await library.save(photo),'Save failed')
  } else if (operation==='recovery') {
    photo.rating=5
    const sidecar=await packProject(photo,await library.original(photo.id),true)
    await library.recovery(photo.id,sidecar)
  } else if (operation==='remove') {
    check(await library.remove(photo.id),'Removal failed')
  } else {
    await restoreProject(library,await readProject(frame.project))
  }
  if (when==='complete') end()
}

function interrupt(name,operation,when,project) {
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe')
    Object.assign(frame.dataset,{name,operation,when})
    frame.project=project
    const timer=setTimeout(()=>frame.finish('Timed out'),15000)
    frame.finish=error=>{
      clearTimeout(timer)
      frame.remove()
      if (error) reject(Error(error))
      else resolve()
    }
    frame.hidden=true
    frame.src='storage-interrupt.html#frame'
    document.body.append(frame)
  })
}

async function checkStores(name,expected) {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open(name)
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  try {
    const tx=db.transaction(['originals','thumbs','settings'])
    const keys=await Promise.all(['originals','thumbs','settings'].map(store=>new Promise((resolve,reject)=>{
      const request=tx.objectStore(store).getAllKeys()
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })))
    for (const ids of keys.slice(0,2)) check(ids.length===expected.size&&ids.every(id=>expected.has(id)),'Orphaned media')
    for (const key of keys[2]) {
      const id=/^(?:photo-write:|recovery-)(.+)$/.exec(key)?.[1]
      if (id) check(expected.has(id),'Orphaned settings')
    }
  } finally {
    db.close()
  }
}

async function trial(file,operation,when) {
  const name='svelo-interrupt-test-'+crypto.randomUUID()
  let library=await openLibrary(undefined,name)
  try {
    const first=await library.add(file)
    first.data=newEdits(first.id)
    first.rating=2
    check(await library.save(first),'Seed save')
    await library.select(first.id)
    await library.recovery(first.id,await packProject(first,file,true))
    cubes.set('fixture',{id:'fixture',name:'Fixture',size:2,min:[0,0,0],max:[1,1,1],data:new Float32Array(24)})
    record(first.data,{...first.data.history[0].settings,lutId:'fixture'},'Apply LUT')
    const packed=await packProject(first,file)
    library.dispose()
    await interrupt(name,operation,when,packed)
    library=await openLibrary(undefined,name)
    const photos=library.photos.filter(p=>!p.demo)
    await checkStores(name,new Set(photos.map(p=>p.id)))
    for (const photo of photos) check((await library.original(photo.id)).size===file.size,'Original lost')
    const photo=photos[0]
    const checkpoint=photo&&await library.recovery(photo.id)
    const saved=checkpoint&&await readProject(checkpoint.blob)
    let after
    if (operation==='remove') {
      after=!photos.length
      if (!after) check(photos.length===1&&saved?.rating===2,'Interrupted removal lost recovery')
    } else if (operation==='edit') {
      after=photo.rating===5&&photo.data.cursor===1
      check(after||photo.rating===2&&photo.data.cursor===0,'Partial edit')
      check(saved?.rating===2,'Edit changed recovery')
    } else if (operation==='recovery') {
      after=saved?.rating===5
      check((after||saved?.rating===2)&&photo.rating===2,'Damaged recovery')
    } else {
      after=photos.length===2
      check(after?cubes.size===1&&cubes.has(photos[1].data.history[1].settings.lutId):
        photos.length===1&&!cubes.size,'Partial project restore')
    }
    if (when==='complete') check(after,'A completed operation was lost')
    log(`✓ ${operation} · ${when} · ${after?'new':'prior'} state intact`)
  } finally {
    library.dispose()
    indexedDB.deleteDatabase(name)
  }
}

if (location.hash==='#frame'&&window.frameElement) {
  const frame=window.frameElement
  child(frame).catch(e=>frame.finish(e.message))
} else {
  try {
    const source=await (await fetch('../assets/photos/1.jpg')).blob()
    const file=new File([source],'Close.jpg',{type:'image/jpeg'})
    for (const operation of ['edit','recovery','restore','remove'])
      for (const when of ['queued','submitted','complete']) await trial(file,operation,when)
    document.body.dataset.result='pass'
  } catch(error) {
    log('ERROR '+error.message+'\n'+error.stack)
    document.body.dataset.result='fail'
  }
}
