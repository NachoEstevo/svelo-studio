import {openLibrary,loadPhoto} from '../lib/library.js'
import {newEdits,record} from '../lib/settings.js'
import {packProject,readProject,restoreProject} from '../lib/project.js'
import {cameraProfiles,prepareProfile} from '../lib/local-profiles.js'
import {cubes} from '../engine/cube.js'
import {dualDngFixture,profileFixture} from './profile-fixture.js'

const name='svelo-storage-test-'+crypto.randomUUID()
const warnings=[]
const log=message=>document.querySelector('pre').textContent+=message+'\n'
function check(message,pass) {
  if (!pass) throw Error(message)
  log('✓ '+message)
}
function reject(promise) { return promise.then(()=>false,()=>true) }

// Limit fault injection to this test page and this randomly named database.
async function fault(at,fn) {
  const proto=at==='commit'?IDBTransaction.prototype:IDBObjectStore.prototype
  const method=at==='commit'?'commit':at==='originals'?'add':'put'
  const previous=proto[method]
  let called=false
  proto[method]=function(...args) {
    const tx=at==='commit'?this:this.transaction
    if (tx.db.name===name&&tx.mode==='readwrite'&&(at==='commit'||this.name===at)) {
      called=true
      if (at==='commit') return this.abort()
      throw new DOMException('Test quota reached','QuotaExceededError')
    }
    return previous.apply(this,args)
  }
  try { return await fn() }
  finally {
    if (previous) proto[method]=previous
    else delete proto[method]
    if (!called) throw Error('Storage fault was not exercised at '+at)
  }
}

async function counts() {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open(name)
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  try {
    const stores=Array.from(db.objectStoreNames)
    const tx=db.transaction(stores)
    const sizes=await Promise.all(stores.map(store=>new Promise((resolve,reject)=>{
      const request=tx.objectStore(store).count()
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })))
    return JSON.stringify(sizes)
  } finally { db.close() }
}

let library,other,file
const open=()=>openLibrary(message=>warnings.push(message),name)
async function reopen() {
  library?.dispose()
  library=await open()
  return library.photos.at(-1)
}

async function writes() {
  await reopen()
  const empty=await counts()
  let photo=await fault('originals',()=>library.add(file))
  check('A quota error preserves a temporary original without partial records',library.status(photo)==='temporary'&&
    warnings.at(-1)?.includes('full')&&(await library.original(photo.id)).size===file.size&&await counts()===empty)
  photo.data=newEdits(photo.id)
  record(photo.data,{...photo.data.history[0].settings,exposure:.75},'Exposure')
  await library.select(photo.id)
  const backup=await packProject(photo,await library.original(photo.id))
  check('Temporary edits can be downloaded before freeing storage',(await readProject(backup)).data.cursor===1)
  check('Recovery cannot be attached to a temporary source',await reject(library.recovery(photo.id,backup)))
  check('An aborted retry leaves the original available',!await fault('commit',()=>library.retry(photo))&&
    library.unsaved===1&&await counts()===empty)
  const retries=await Promise.all([library.retry(photo),library.retry(photo)])
  check('Concurrent retries publish the photo once',retries.every(Boolean)&&!library.unsaved)
  photo=await reopen()
  check('Retry restores selection, history, original and rating after reload',library.photos.length===9&&
    library.activeId===photo.id&&photo.data.cursor===1&&(await library.original(photo.id)).size===file.size)
  const key=photo.id
  const before=await counts()
  photo.rating=4
  check('Failed changes stay visible and marked',!await fault('photos',()=>library.save(photo))&&
    library.status(photo)==='unsaved'&&photo.rating===4)
  other=await open()
  check('A failed save keeps the prior durable rating',other.photos.at(-1).rating===0)
  other.dispose()
  check('Retry commits the edit and clears the warning',await library.retry(photo)&&!library.unsaved)
  const sidecar=await packProject(photo,await library.original(key),true)
  await library.recovery(key,sidecar)
  const newer=new Blob(['replacement'])
  check('Aborted recovery replacement leaves the old point intact',
    await fault('commit',()=>reject(library.recovery(key,newer)))&&(await library.recovery(key)).blob.size===sidecar.size)
  check('An aborted removal keeps selection, thumbnail and recovery',
    !await fault('commit',()=>library.remove(key))&&library.activeId===key&&library.photos.includes(photo)&&
    (await (await fetch(photo.thumb)).blob()).size>0&&(await library.recovery(key)).blob.size===sidecar.size)
  photo=await reopen()
  check('Original and recovery survive interrupted removal',photo.rating===4&&(await library.recovery(key)).blob.size===sidecar.size)
  const saves=[]
  for (let i=0;i<18;i++) {
    photo.rating=i%6
    saves.push(library.save(photo))
  }
  check('Rapid edits serialize without a false conflict',(await Promise.all(saves)).every(Boolean))
  check('Last acknowledged rating survives reopening',(await reopen()).rating===5)
  check('Removal clears the photo and recovery',await library.remove(key)&&!await library.recovery(key)&&await counts()!==before)
}

async function tabs() {
  let photo=await library.add(file,true)
  photo.data=newEdits(photo.id)
  await library.save(photo)
  other=await open()
  const second=other.photos.at(-1)
  second.rating=5
  await other.save(second)
  photo.rating=1
  check('A stale tab cannot overwrite a newer rating',!await library.save(photo)&&library.status(photo)==='conflict')
  check('A stale tab cannot delete a newer edit',!await library.remove(photo.id)&&library.photos.includes(photo))
  photo=await reopen()
  check('The other tab’s committed revision wins',photo.rating===5)
  await loadPhoto(library,photo,{preview:true,active:true})
  await library.select(photo.id)
  await other.remove(photo.id)
  const after=await counts()
  photo.rating=2
  check('A stale edit cannot revive a removed original',!await library.save(photo)&&await counts()===after)
  const original=await library.original(photo.id)
  const project=await readProject(await packProject(photo,original))
  check('The active original can still rescue a separate project',project.rating===2&&project.original.size===file.size)
  check('A stale thumbnail or recovery cannot create orphan records',!await library.updateThumb(photo,file)&&
    await reject(library.recovery(photo.id,file))&&await counts()===after)
  other.dispose()
  await reopen()
  check('No missing-original row appears after reload',library.photos.length===8)
}

async function projects() {
  const raw=new File([dualDngFixture()],'Studio.dng')
  const camera=await library.add(raw,true)
  const dcp=new File([profileFixture()],'Wide.dcp')
  const {id,profile}=await prepareProfile(dcp,library.takePreview(camera.id).scene.model)
  cameraProfiles.set(id,profile)
  cubes.set('test',{id:'test',name:'Studio',size:2,min:[0,0,0],max:[1,1,1],data:new Float32Array(24)})
  record(camera.data,{...camera.data.history[0].settings,cameraProfile:id,lutId:'test'},'Select profile and LUT')
  const packed=await packProject(camera,raw)
  const project=await readProject(packed)
  await reopen()
  const before=await counts()
  const restore=()=>restoreProject(library,project,project.original,new Map([[id,dcp]]))
  check('A failed project commit publishes no DCP, LUT, thumbnail or original',
    await fault('commit',()=>reject(restore()))&&await counts()===before&&!cameraProfiles.size&&!cubes.size&&library.photos.length===9)
  const restored=await restore()
  const last=await reopen()
  check('A second attempt restores all project dependencies',restored.id===last.id&&cameraProfiles.has(id)&&
    cubes.has(last.data.history[1].settings.lutId)&&(await library.original(last.id)).size===raw.size)
  const broken=new File([file],file.name,{type:file.type})
  broken.arrayBuffer=async()=>{throw new RangeError('Test allocation failure')}
  const temporary=await library.add(broken)
  check('An original read failure keeps a recoverable temporary photo',library.status(temporary)==='temporary'&&
    (await library.original(temporary.id)).size===file.size)
  check('Read failure during retry keeps the temporary photo',await reject(library.retry(temporary))&&library.unsaved===1)
  delete broken.arrayBuffer
  const retry=library.retry(temporary)
  const removed=library.remove(temporary.id)
  check('Removal waits for an in-flight retry',await retry&&await removed)
  await reopen()
  check('The retried photo stays removed',!library.photos.some(p=>p.id===temporary.id))
}

try {
  const source=await (await fetch('../assets/photos/1-small.jpg')).blob()
  file=new File([source],'Storage.jpg',{type:'image/jpeg'})
  await writes()
  await tabs()
  await projects()
  document.body.dataset.result='pass'
} catch (error) {
  log('ERROR '+error.message+'\n'+error.stack)
  document.body.dataset.result='fail'
} finally {
  other?.dispose()
  library?.dispose()
  indexedDB.deleteDatabase(name)
}
