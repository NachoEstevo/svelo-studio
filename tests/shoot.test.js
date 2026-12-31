import assert from 'node:assert/strict'
import test from 'node:test'
import {cubes} from '../engine/cube.js'
import {defaults,newEdits,record} from '../lib/settings.js'
import {packProject,indexedSidecarReader} from '../lib/project.js'
import {packShoot,readShoot,bundleSidecars} from '../lib/shoot.js'
import {shootLinks,matchFiles,matchLibrary,restoreShoot} from '../lib/shoot-links.js'
import {historicalSidecar,shootSettings} from './shoot-fixture.js'

const file=new File(['private-original-pixels'.repeat(8192)],'Sea.jpg',{type:'image/jpeg'})
const other=new File(['X',file.slice(1)],'Sea.jpg',{type:'image/jpeg'})
const photo=id=>({id,name:'Sea.jpg',width:300,height:200,rating:3,data:newEdits(id)})
const library={
  original:async id=>id==='other'?other:file,
  addShoot:async (projects,prepare)=>{
    const rows=[]
    for (const project of projects) rows.push(await prepare(project))
    return rows
  },
}
const table=(id,space)=>({id,name:'Print',space,size:17,data:new Float32Array(17**3*3).fill(.4),min:[0,0,0],max:[1,1,1]})

test('Shoot keeps ordered edits, duplicate filenames and one copy of each table payload',async()=>{
  try {
    const photos=['first','second','other'].map(photo)
    const lut=table('wide','display-p3')
    cubes.set(lut.id,lut)
    for (const [i,item] of photos.entries()) {
      record(item.data,{...defaults(),lutId:lut.id,exposure:i+1},'Print')
      record(item.data,{...defaults(),exposure:-1},'Redo')
      item.data.cursor=1
    }
    const pending=packShoot(library,photos)
    photos[0].data.cursor=0
    photos[0].rating=1
    const blob=await pending
    assert(blob.size<lut.data.byteLength*2)
    assert.equal((await blob.text()).includes('private-original-pixels'),false)
    const shoot=await readShoot(blob)
    assert.equal(shoot.projects.length,3)
    assert.equal(shoot.projects[0].rating,3)
    assert.equal(shoot.projects[0].data.cursor,1)
    assert.equal(shoot.sources.size,2)
    assert.equal(shoot.projects[0].tables[0].data,shoot.projects[1].tables[0].data)
    cubes.clear()
    const links=shootLinks()
    await matchFiles(shoot,links,[other,other])
    assert.equal(links.originals.size,1)
    await assert.rejects(restoreShoot(library,shoot,links),/every original/)
    await matchFiles(shoot,links,[new File([file],'renamed.jpg')])
    const rows=await restoreShoot(library,shoot,links)
    assert.deepEqual(rows.map(r=>r.project.data.history[1].settings.exposure),[1,2,3])
    assert.equal(rows.flatMap(r=>r.project.tables).length,1)
    const [first,second]=rows.map(r=>r.project)
    assert.equal(first.tables[0].space,'display-p3')
    assert.equal(first.tables[0].id,second.data.history[1].settings.lutId)
    assert.equal(first.data.history[2].label,'Redo')
    assert.equal(await rows[2].original.text(),await other.text())
    assert.equal(rows[0].original.name,file.name)
    assert.equal(cubes.size,0)
  } finally { cubes.clear() }
})

test('Numeric LUT duplicates retain their primaries and domain through conflicts',async()=>{
  try {
    const files=[]
    for (const [i,space] of [undefined,'srgb','display-p3','display-p3'].entries()) {
      const lut=table('id',space)
      if (i===3) lut.max=[2,2,2]
      cubes.set('id',lut)
      const item=photo('item')
      item.data.history[0].settings.lutId='id'
      files.push(await packProject(item,file,true))
    }
    cubes.clear()
    cubes.set('id',{...table('id','srgb'),data:new Float32Array(17**3*3)})
    const shoot=await readShoot(await bundleSidecars(files))
    const links=shootLinks()
    await matchLibrary(shoot,links,{...library,photos:[photo('item')]})
    const rows=await restoreShoot(library,shoot,links)
    const tables=rows.flatMap(v=>v.project.tables)
    assert.equal(tables.length,4)
    assert.deepEqual(tables.map(v=>v.name),['Print (2)','Print (3)','Print (4)','Print (5)'])
    assert.deepEqual(tables.map(v=>v.space),[undefined,'srgb','display-p3','display-p3'])
    assert.deepEqual(tables[3].max,[2,2,2])
    assert.equal(cubes.get('id').data[0],0)
    for (const table of tables) cubes.set(table.id,table)
    const again=await restoreShoot(library,shoot,links)
    assert.equal(again.flatMap(v=>v.project.tables).length,0)
    assert.deepEqual(again.map(v=>v.project.data.history[0].settings.lutId),tables.map(v=>v.id))
  } finally { cubes.clear() }
})

test('Indexed sidecars verify each distinct block and check every reference within an opening',async()=>{
  try {
    const lut=table('map','srgb')
    cubes.set(lut.id,lut)
    const item=photo('item')
    item.data.history[0].settings.lutId=lut.id
    const packed=await packProject(item,file,true)
    const length=lut.data.byteLength
    const prefix=packed.slice(0,-length),block=packed.slice(-length)
    const read=indexedSidecarReader()
    const a=await read([prefix,block])
    const b=await read([prefix,block])
    assert.equal(a.tables[0].data,b.tables[0].data)
    const separate=await indexedSidecarReader()([prefix,block])
    assert.notEqual(a.tables[0].data,separate.tables[0].data)
    lut.data.fill(.8)
    const other=await packProject(item,file,true)
    await assert.rejects(read([other.slice(0,-length),block]),/damaged/)
    await assert.rejects(read([prefix,other.slice(-length)]),/damaged/)
    await assert.rejects(read([prefix,block.slice(1)]),/damaged/)
    await assert.rejects(read([prefix]),/damaged/)
    await assert.rejects(read([packed,block]),/damaged/)
  } finally { cubes.clear() }
})

test('A mixed shoot preserves ratings, controls and mask links across renderer versions 1–22',async()=>{
  const processes={1:undefined,10:'rgb16',11:'p3-16',14:'p3'}
  const versions=Array.from({length:22},(_,i)=>i+1)
  const processFor=n=>Object.hasOwn(processes,n)?processes[n]:'scene'
  const sidecars=await Promise.all(versions.map(n=>historicalSidecar(file,n,processFor(n),shootSettings(n))))
  const shoot=await readShoot(await bundleSidecars(sidecars))
  const links=shootLinks()
  await matchFiles(shoot,links,[file])
  const rows=await restoreShoot(library,shoot,links)
  for (const [i,version] of versions.entries()) {
    const process=processFor(version)
    const {data,rating}=rows[i].project
    assert.equal(data.process,process)
    assert.equal(rating,3)
    assert.equal(data.history[0].settings.recoveryLegacy,version<13&&process==='scene')
    for (const [key,value] of Object.entries(shootSettings(version))) {
      assert.deepEqual(data.history[0].settings[key],value,'Version '+version+' · '+key)
    }
  }
  await assert.rejects(bundleSidecars([await historicalSidecar(file,1,'scene')]),/version/)
  await assert.rejects(bundleSidecars([await historicalSidecar(file,9,'p3-16')]),/damaged/)
  for (const version of [3,4,5,6,7,8,9,11,12,15,16,17,18,19,20,21,22]) {
    const early=await historicalSidecar(file,version-1,'scene',shootSettings(version))
    await assert.rejects(bundleSidecars([early]),/damaged/)
  }
})

test('Shoot corruption, missing files and cancellation fail before publication',async()=>{
  const item=photo('item')
  const blob=await packShoot(library,[item])
  await assert.rejects(packShoot(library,[]),/Select photos/)
  await assert.rejects(bundleSidecars([await packProject(item,file)]),/sidecars/)
  await assert.rejects(readShoot(blob.slice(0,-1)))
  await assert.rejects(readShoot(new Blob([blob,'extra'])))
  for (const i of [0,10,12,44,blob.size-1]) {
    const data=new Uint8Array(await blob.arrayBuffer())
    data[i]^=1
    await assert.rejects(readShoot(new Blob([data])))
  }
  await assert.rejects(packShoot(library,[item],{signal:AbortSignal.abort()}),/abort/i)
  await assert.rejects(readShoot(blob,{signal:AbortSignal.abort()}),/abort/i)
  const links=shootLinks()
  const shoot=await readShoot(blob)
  let reads=0
  const irrelevant=new File(['small'],'small.jpg')
  irrelevant.arrayBuffer=async()=>{reads++;return new ArrayBuffer(5)}
  await matchFiles(shoot,links,[irrelevant,other])
  assert.equal(reads,0)
  assert.equal(links.originals.size,0)
  await matchFiles(shoot,links,[file])
  links.originals.get(shoot.projects[0].source.hash).file=other
  await assert.rejects(restoreShoot(library,shoot,links),/exact original/)
  assert.equal(links.originals.size,0)
})
