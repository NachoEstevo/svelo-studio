import test from 'node:test'
import assert from 'node:assert/strict'
import { cubes } from '../engine/cube.js'
import { newEdits, defaults, record } from '../lib/settings.js'
import { newPoint } from '../lib/points.js'
import { newMask } from '../lib/geo.js'
import { readProject, packProject, restoreProject } from '../lib/project.js'
import { batchJobs, exportNames } from '../lib/project-batch.js'
import { checksum, zipPhotos } from '../lib/project-zip.js'

const file=new File(['source bytes'],'Coast.jpg',{type:'image/jpeg'})
const photo=()=>({id:'local',name:file.name,width:123,height:456,rating:4,data:newEdits('local')})
const library={ add:async(file,keep,project)=>({file,keep,...project}) }

test('A portable project preserves the original, undo and redo, Point Color and referenced LUTs',async()=>{
  const item=photo(), s=defaults()
  s.masks.push(newMask('radial',s.crop))
  s.points.push({...newPoint([220,140,80],true),mask:0})
  record(item.data,s,'Skin')
  s.lutId='fixture'
  record(item.data,s,'LUT')
  item.data.cursor=1
  const lut={size:2,id:s.lutId,name:'Test LUT',data:new Float32Array(24).fill(.25),min:[0,0,0],max:[1,1,1]}
  cubes.set(s.lutId,lut)
  const blob=await packProject(item,file)
  const project=await readProject(blob)
  assert.deepEqual(project.data,item.data)
  assert.equal(project.rating,item.rating)
  assert.equal(await project.original.text(),await file.text())
  assert.deepEqual(project.tables[0].data,lut.data)
  assert.equal((await restoreProject(library,project)).tables.length,0)
  cubes.set(s.lutId,{...lut,data:new Float32Array(24).fill(.5)})
  const copy=await restoreProject(library,project)
  assert.equal(copy.tables[0].name,'Test LUT (2)')
  assert.equal(copy.data.history[2].settings.lutId,copy.tables[0].id)
  assert.notEqual(copy.tables[0].id,s.lutId)
  assert.equal(cubes.get(s.lutId).data[0],.5)
  cubes.delete(s.lutId)
  await assert.rejects(packProject(item,file),/missing/)
})

test('Sidecars verify the bytes, preserve browser filenames and accept renamed originals',async()=>{
  const item=photo()
  const project=await readProject(await packProject(item,file,true))
  assert.equal(project.original,null)
  await assert.rejects(restoreProject(library,project,new File(['source bytez'],'Coast.jpg')),/exact original/)
  const restored=await restoreProject(library,project,new File([file],'renamed.jpg'))
  assert.equal(restored.file.name,item.name)
  assert.equal(await restored.file.text(),await file.text())
})

test('Reject truncated, altered or malformed projects before library writes',async()=>{
  const item=photo()
  const blob=await packProject(item,file)
  await assert.rejects(readProject(blob.slice(0,-1)))
  const bytes=new Uint8Array(await blob.arrayBuffer())
  bytes[44]^=1
  await assert.rejects(readProject(new Blob([bytes])))
  bytes[44]^=1
  bytes[bytes.length-1]^=1
  await assert.rejects(restoreProject(library,await readProject(new Blob([bytes]))),/damaged/)
  const settings=item.data.history[0].settings
  settings.points=[{rgb:[1,2,3]}]
  await assert.rejects(packProject(item,file),/settings/)
  settings.points=[]
  settings.crop.w=0
  await assert.rejects(packProject(item,file),/settings/)
})

test('Old settings receive defaults and repeated brush mattes occupy one block',async()=>{
  const item=photo(), s=defaults()
  delete item.data.history[0].settings.points
  const bitmap='data:image/png;base64,iVBORw0KGgo'+'A'.repeat(10000)
  s.masks.push({...newMask('brush',s.crop),bitmap,strokes:[]})
  record(item.data,s,'Subject')
  for (let i=1;i<=5;i++) record(item.data,{...s,contrast:i},'Contrast')
  const blob=await packProject(item,file)
  assert.ok(blob.size<bitmap.length*3)
  const copy=await restoreProject(library,await readProject(blob))
  assert.deepEqual(copy.data.history[0].settings.points,[])
  assert.equal(copy.data.history[6].settings.masks[0].bitmap,bitmap)
})

test('Export names handle unsafe characters, duplicates, Unicode and sequence numbers',()=>{
  const photos=[photo(),{...photo(),name:'coast.png'},{...photo(),name:'../旅|行.webp'}]
  assert.deepEqual(exportNames(photos,'{name}','jpeg'),['Coast.jpg','coast (2).jpg','-旅-行.jpg'])
  assert.deepEqual(exportNames(photos,'{n}-{stars}','png16'),['001-4.png','002-4.png','003-4.png'])
  const jobs=batchJobs(photos,'{name}','png')
  photos[0].data.history[0].settings.exposure=2
  assert.equal(jobs[0].settings.exposure,0)
})

test('Store-only ZIP has the standard CRC and one directory entry per finished photo',async()=>{
  const blob=new Blob(['123456789'])
  const crc=await checksum(blob)
  assert.equal(crc,0xcbf43926)
  const zip=zipPhotos([{name:'Día 1.jpg',blob,crc},{name:'Día 2.jpg',blob,crc}])
  const data=new DataView(await zip.arrayBuffer())
  assert.equal(data.getUint32(0,true),0x04034b50)
  assert.equal(data.getUint32(14,true),crc)
  assert.equal(data.getUint32(zip.size-22,true),0x06054b50)
  assert.equal(data.getUint16(zip.size-12,true),2)
  assert.equal(data.getUint32(data.getUint32(zip.size-6,true),true),0x02014b50)
  await assert.rejects(checksum(blob,AbortSignal.abort()),/abort/i)
})

test('Scene projects preserve the camera process, tonal controls and P3 sample primaries',async()=>{
  const item=photo()
  item.data.process='scene'
  const s={...defaults(),rolloff:68,recovery:15,points:[{...newPoint([89,231,89]),space:'display-p3'}]}
  record(item.data,s,'Adjust highlights')
  const restored=await restoreProject(library,await readProject(await packProject(item,file)))
  assert.deepEqual(restored.data,item.data)
  s.rolloff=110
  record(item.data,s,'Invalid value')
  await assert.rejects(packProject(item,file),/settings/)
  item.data.process='unknown'
  await assert.rejects(packProject(item,file),/settings/)
})

test('A version one project keeps the previous rendering process',async()=>{
  const item=photo()
  const s=item.data.history[0].settings
  delete s.rolloff
  delete s.recovery
  const bytes=new Uint8Array(await (await packProject(item,file)).arrayBuffer())
  const manifest=bytes.subarray(44,44+new DataView(bytes.buffer).getUint32(8,true))
  const json=new TextDecoder().decode(manifest).replace('"renderer":2','"renderer":1')
  manifest.set(new TextEncoder().encode(json))
  bytes.set(new Uint8Array(await crypto.subtle.digest('SHA-256',manifest)),12)
  const restored=await restoreProject(library,await readProject(new Blob([bytes])))
  assert.equal(restored.data.process,undefined)
  assert.deepEqual(restored.data.history[0].settings,defaults())
})
