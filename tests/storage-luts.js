import {openLibrary} from '../lib/library.js'
import {newEdits,record} from '../lib/settings.js'
import {packProject,readProject,restoreProject} from '../lib/project.js'
import {packShoot,readShoot} from '../lib/shoot.js'
import {matchFiles,restoreShoot,shootLinks} from '../lib/shoot-links.js'
import {cubes} from '../engine/cube.js'

const log=message=>document.querySelector('pre').textContent+=message+'\n'
function check(ok,label) {
  if (!ok) throw Error(label)
  log('✓ '+label)
}
const table=size=>({size,min:[0,0,0],max:[1,1,1],data:new Float32Array(size**3*3).fill(.25),space:'display-p3'})

async function peer(frame,name) {
  // A second JavaScript realm has its own stale photo list and LUT catalog.
  return new Promise((resolve,reject)=>{
    Object.assign(frame,{hidden:true,src:'storage-luts.html#peer',ready:resolve,failed:reject})
    frame.dataset.name=name
    document.body.append(frame)
  })
}

async function exercise(file,scenario) {
  const name='svelo-lut-test-'+crypto.randomUUID()
  const frame=document.createElement('iframe')
  const open=()=>openLibrary(undefined,name)
  let library=await open(),other
  try {
    const photo=await library.add(file)
    const id=await library.storeCube('Studio',table(2))
    other=await peer(frame,name)
    const data=photo.data=newEdits(photo.id)
    record(data,{...data.history[0].settings,lutId:id},'Apply LUT')
    const remove=()=>other.removeCube(id)
    const save=()=>library.save(photo)
    let expected=photo
    if (scenario==='redo') {
      data.cursor=0
      check(await save()&&!await remove(),'Removing a LUT in use only by redo archives it')
    } else if(scenario==='simultaneous') {
      const [saved]=await Promise.all([save(),remove()])
      check(saved,'The edit can commit while a second tab requests deletion')
    } else {
      check(await remove()&&cubes.has(id),'A second tab can remove an unused LUT before '+scenario)
      if(scenario==='conflict') {
        const stale=other.photos.at(-1)
        stale.rating=4
        check(await other.save(stale)&&!await save()&&library.status(photo)==='conflict',
          'A newer rating still wins the revision check')
      } else if(scenario==='project') {
        const project=await readProject(await packProject(photo,file))
        expected=await restoreProject(library,project)
      } else if(scenario==='shoot') {
        const shoot=await readShoot(await packShoot(library,[photo,photo]))
        const links=shootLinks()
        await matchFiles(shoot,links,[file])
        const photos=await restoreShoot(library,shoot,links)
        expected=photos.at(-1)
      } else if(scenario==='retry') {
        const proto=IDBObjectStore.prototype,add=proto.add
        let blocked=false
        try {
          proto.add=function(...args) {
            if (this.transaction.db.name===name&&this.name==='cubes') {
              blocked=true
              throw new DOMException('No room for the LUT','QuotaExceededError')
            }
            return add.apply(this,args)
          }
          check(!await save()&&blocked&&library.status(photo)==='unsaved'&&!cubes.get(id).archived,
            'A failed LUT write leaves the edit unsaved and the active table intact')
        } finally { proto.add=add }
        check(await library.retry(photo),'Retry can protect the edit after freeing space')
      } else check(await save(),'Apply the LUT still open in the first tab')
    }
    library.dispose()
    library=await open()
    const copy=library.photos.at(-1)
    if (scenario==='conflict') {
      check(copy.rating===4&&!cubes.has(id),'A rejected edit cannot restore a deleted LUT')
      return
    }
    const project=await readProject(await packProject(copy,await library.original(copy.id)))
    const lut=project.tables[0]
    check(copy.id===expected.id&&project.data.cursor===data.cursor&&lut?.id===id&&lut.archived&&
      lut.space==='display-p3'&&lut.data.every(v=>v===.25)&&project.data.history[1].settings.lutId===id,
      scenario+' preserves color and portable project export after reload')
  } finally {
    other?.dispose()
    frame.remove()
    library.dispose()
    indexedDB.deleteDatabase(name)
  }
}

async function benchmark() {
  const name='svelo-lut-test-'+crypto.randomUUID()
  const library=await openLibrary(undefined,name)
  try {
    const id=await library.storeCube('Large',table(65))
    const photos=library.photos.slice(1,3)
    const times=[[],[]]
    for (const [i,photo] of photos.entries()) {
      const data=photo.data=newEdits(photo.id)
      for (let j=1;j<=6;j++) record(data,{...data.history[0].settings,contrast:j,lutId:i?id:''},'Edit '+j)
    }
    for (let group=0;group<6;group++) {
      for (const i of group%2?[0,1]:[1,0]) {
        const photo=photos[i],start=performance.now()
        for (let n=0;n<80;n++) {
          photo.data.history.at(-1).settings.contrast=n
          if (!await library.save(photo)) throw Error('Benchmark write failed')
        }
        if (group) times[i].push((performance.now()-start)/80)
      }
    }
    const [without,withLUT]=times.map(samples=>samples.sort((a,b)=>a-b)[2].toFixed(3))
    log('Median of five groups of 80 saves · '+without+' ms per save without a LUT · '+withLUT+' ms with 65³')
  } finally {
    library.dispose()
    indexedDB.deleteDatabase(name)
  }
}

if(location.hash==='#peer'&&window.frameElement) {
  const frame=window.frameElement
  const name=frame.dataset.name
  if (!/^svelo-lut-test-[a-f0-9-]{36}$/.test(name)) throw Error('Expected an isolated test database')
  openLibrary(undefined,name).then(frame.ready,frame.failed)
} else {
  try {
    const blob=await (await fetch('../assets/photos/1-small.jpg')).blob()
    const file=new File([blob],'Edit.jpg',{type:'image/jpeg'})
    for (const scenario of ['redo','apply','simultaneous','retry','conflict','project','shoot']) {
      await exercise(file,scenario)
    }
    if (location.search.includes('stress')) await benchmark()
    document.body.dataset.result='pass'
  } catch(error) {
    log('ERROR '+error.message+'\n'+error.stack)
    document.body.dataset.result='fail'
  }
}
