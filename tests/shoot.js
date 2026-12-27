import {openLibrary,loadPhoto} from '../lib/library.js'
import {packProject} from '../lib/project.js'
import {bundleSidecars,readShoot} from '../lib/shoot.js'
import {matchFiles,matchLibrary,restoreShoot,shootLinks} from '../lib/shoot-links.js'
import {cameraProfiles,prepareProfile} from '../lib/local-profiles.js'
import {cubes} from '../engine/cube.js'
import {newEdits,record} from '../lib/settings.js'
import {createPng16} from '../lib/png16.js'
import {dualDngFixture,profileFixture} from './profile-fixture.js'
import {historicalSidecar,shootSettings} from './shoot-fixture.js'

const log=message=>document.querySelector('pre').textContent+=message+'\n'
const name='svelo-shoot-test-'+crypto.randomUUID()
const rejected=promise=>promise.then(()=>false,()=>true)
function check(message,ok) {
  if (!ok) throw Error(message)
  log('✓ '+message)
}
let library
async function reopen() {
  library?.dispose()
  library=await openLibrary(undefined,name)
}

function request(req) {
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}

async function snapshot() {
  const db=await request(indexedDB.open(name))
  try {
    const stores=Array.from(db.objectStoreNames)
    const tx=db.transaction(stores)
    const rows=await Promise.all(stores.map(k=>request(tx.objectStore(k).getAllKeys())))
    return Object.fromEntries(stores.map((k,i)=>[k,rows[i]]))
  } finally { db.close() }
}

async function interrupted() {
  if (!navigator.locks) {
    const large=[{source:{hash:'test',size:128*2**20+1}}]
    const result=await library.addShoot(large,()=>{throw Error('Unexpected read')}).catch(e=>e.message)
    check('Without Web Locks, a large import stops before reading originals',result.includes('128 MiB'))
    return
  }
  const token=crypto.randomUUID()
  const db=await request(indexedDB.open(name))
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(['originals'],'readwrite')
    tx.objectStore('originals').add({bytes:new ArrayBuffer(16)},'shoot-'+token+'-0')
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error)
  })
  db.close()
  await navigator.locks.request('svelo:'+name+':pending-shoot:'+token,async()=>{
    await reopen()
    check('A live writer in a second tab keeps its staged data',(await snapshot()).originals.length===1)
  })
  await reopen()
  const keys=await snapshot()
  check('Reopening reclaims abandoned staging records',!keys.originals.length)
}

async function fixture() {
  const source=await (await fetch('../assets/photos/1-small.jpg')).blob()
  const jpeg=new File([source],'Photo.jpg',{type:'image/jpeg'})
  const raw=new File([dualDngFixture()],'Camera.dng')
  const dcp=new File([profileFixture()],'Camera.dcp')
  const writer=createPng16(32,16,'display-p3')
  const pixels=new Uint16Array(32*16*4)
  for (let i=0;i<512;i++) pixels.set([22886+i,59396,22882,65535],i*4)
  await writer.write({x:0,y:0,w:32,h:16},pixels)
  const p3=new File([await writer.finish()],'P3.png',{type:'image/png'})
  const photo=await library.add(jpeg)
  const camera=await library.add(raw,true)
  const {id,profile}=await prepareProfile(dcp,library.takePreview(camera.id).scene.model)
  cameraProfiles.set(id,profile)
  cubes.set('wide',{id:'wide',name:'Studio',size:2,space:'display-p3',min:[0,0,0],max:[1,1,1],data:new Float32Array(24)})
  record(camera.data,{...camera.data.history[0].settings,cameraProfile:id,lutId:'wide'},'Camera profile')
  camera.data.cursor=0
  photo.data=newEdits(photo.id)
  const settings={...photo.data.history[0].settings,...shootSettings(16),exposure:-.5,lutId:'wide'}
  record(photo.data,settings,'Print')
  record(photo.data,{...settings,sky:null},'Remove sky')
  photo.data.cursor=1
  const packed=await bundleSidecars([
    await historicalSidecar(jpeg,1,undefined,{exposure:.25},[photo.width,photo.height]),
    await packProject(photo,jpeg,true),
    await historicalSidecar(p3,10,'p3-16',{contrast:12},[32,16]),
    await packProject(camera,raw,true),
  ])
  await library.remove(photo.id)
  await library.remove(camera.id)
  await reopen()
  return {jpeg,raw,p3,dcp,id,packed}
}

async function verify() {
  await reopen()
  await interrupted()
  const {jpeg,raw,p3,dcp,id,packed}=await fixture()
  const shoot=await readShoot(packed)
  const links=shootLinks()
  const empty=JSON.stringify(await snapshot())
  const unchanged=async()=>JSON.stringify(await snapshot())===empty&&!cameraProfiles.size&&!cubes.size&&library.photos.length===8
  const restore=options=>restoreShoot(library,shoot,links,options)
  check('Four revisions reference three originals and one external DCP',shoot.projects.length===4&&
    shoot.sources.size===3&&shoot.profiles.size===1)
  await matchFiles(shoot,links,[raw,p3])
  check('A missing source blocks every write',await rejected(restore())&&await unchanged())
  await matchFiles(shoot,links,[new File([jpeg],'Renamed.jpg'),new File([profileFixture({50936:[2,'Other']})],'Other.dcp')])
  check('A wrong camera profile in the redo branch blocks the shoot',await rejected(restore())&&await unchanged())
  await matchFiles(shoot,links,[dcp])
  links.profiles.set(id,new File([profileFixture({50936:[2,'Other']})],'Camera.dcp'))
  check('A changed camera profile after matching can be linked again',
    await rejected(restore())&&!links.profiles.has(id)&&await unchanged())
  await matchFiles(shoot,links,[dcp])
  const controller=new AbortController()
  const cancelled=await rejected(restore({signal:controller.signal,onProgress:i=>{if (i===1) controller.abort()}}))
  check('Cancellation removes staged originals and publishes nothing',cancelled&&await unchanged())
  const proto=IDBTransaction.prototype,commit=proto.commit
  let aborted=false
  try {
    proto.commit=function(){
      if (this.db.name===name&&this.mode==='readwrite'&&this.objectStoreNames.contains('cubes')) {
        aborted=true
        return this.abort()
      }
      return commit?.call(this)
    }
    check('A final publication failure rolls back media, history, DCPs and LUTs',
      await rejected(restore())&&aborted&&await unchanged())
  } finally {
    if (commit) proto.commit=commit
    else delete proto.commit
  }
  const restored=await restore()
  const keys=await snapshot()
  check('Retry publishes four distinct edits, three original byte records and one LUT',
    restored.length===4&&keys.photos.length===12&&keys.originals.length===3&&keys.thumbs.length===4&&
    keys.cubes.length===1&&cameraProfiles.has(id))
  await reopen()
  const [first,second,wide,camera]=library.photos.slice(8)
  check('Copies share immutable pixels and keep independent edits',first.data.history[0].settings.exposure===.25&&
    second.data.history[1].settings.exposure===-.5&&first.originalId===second.originalId&&first.id!==second.id)
  const {masks,sky}=second.data.history[1].settings
  check('The shoot keeps ordered mask links, brush pressure, sky edits and redo',
    first.rating===3&&second.data.cursor===1&&sky.source==='rose'&&!second.data.history[2].settings.sky&&
    JSON.stringify(masks)===JSON.stringify(shootSettings(16).masks))
  const image=await loadPhoto(library,wide,{preview:true})
  check('A version 10 P3 raster retains original low bits',image.p3&&image.raw16[0]===22886&&image.raw16[4]===22887)
  const edit=camera.data.history[1].settings
  check('RAW redo restores the DCP and a tagged LUT shared with a JPEG',camera.data.cursor===0&&
    cameraProfiles.has(id)&&edit.cameraProfile===id&&edit.lutId===second.data.history[1].settings.lutId&&
    cubes.get(edit.lutId)?.space==='display-p3')
  const reuse=shootLinks()
  await matchLibrary(shoot,reuse,library)
  check('The local library can relink by verified bytes',reuse.originals.size===3)
  await library.remove(first.id)
  await reopen()
  check('Removing one copy keeps its sibling’s source',(await library.original(second.id)).size===jpeg.size)
  await library.remove(second.id)
  check('Removing the last copy reclaims one original',(await snapshot()).originals.length===2)
}
try {
  await verify()
  document.body.dataset.result='pass'
} catch (error) {
  log('ERROR '+error.message+'\n'+error.stack)
  document.body.dataset.result='fail'
} finally {
  library?.dispose()
  indexedDB.deleteDatabase(name)
}
