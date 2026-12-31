import test from 'node:test'
import assert from 'node:assert/strict'
import { cubes } from '../engine/cube.js'
import { newEdits, defaults, record, styleFrom, applyStyle } from '../lib/settings.js'
import { newPoint } from '../lib/points.js'
import { newMask } from '../lib/geo.js'
import { readProject, packProject, restoreProject } from '../lib/project.js'
import { cameraProfiles,prepareProfile } from '../lib/local-profiles.js'
import { profileFixture, mapTags } from './profile-fixture.js'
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

async function rewriteManifest(blob,edit) {
  const bytes = new Uint8Array(await blob.slice(0,44).arrayBuffer())
  const view = new DataView(bytes.buffer)
  const end = 44+view.getUint32(8,true)
  const data = JSON.parse(await blob.slice(44,end).text())
  assert.equal(data.renderer,22)
  edit(data)
  const manifest = new TextEncoder().encode(JSON.stringify(data))
  view.setUint32(8,manifest.length,true)
  bytes.set(new Uint8Array(await crypto.subtle.digest('SHA-256',manifest)),12)
  return new Blob([bytes,manifest,blob.slice(end)])
}

test('Version one and two projects preserve the previous process without enabling embedded profiles',async()=>{
  for (const version of [1,2]) {
    const item=photo()
    if (version===2) item.data.process='scene'
    const legacy=await rewriteManifest(await packProject(item,file),manifest=>{
      manifest.renderer=version
      delete manifest.profiles
      const s=manifest.data.history[0].settings
      delete s.cameraProfile
      delete s.hueSatMap
      delete s.kelvin
      delete s.wbTint
      if (version===1) {
        delete s.rolloff
        delete s.recovery
      }
    })
    const restored=await restoreProject(library,await readProject(legacy))
    assert.equal(restored.data.process,item.data.process)
    assert.deepEqual(restored.data.history[0].settings,defaults())
  }
})

test('Version three keeps embedded camera matrices without activating any map',async()=>{
  const item=photo()
  item.data.process='scene'
  item.data.history[0].settings.cameraProfile='embedded'
  const legacy=await rewriteManifest(await packProject(item,file),manifest=>{
    manifest.renderer=3
    delete manifest.data.history[0].settings.hueSatMap
  })
  const restored=await restoreProject(library,await readProject(legacy))
  assert.deepEqual(restored.data,item.data)
  item.data.history[0].settings.hueSatMap=true
  const mislabeled=await rewriteManifest(await packProject(item,file),manifest=>{manifest.renderer=3})
  await assert.rejects(readProject(mislabeled),/damaged/)
})

test('HueSatMap is a per-photo boolean tied to the selected camera profile',async()=>{
  const item=photo()
  item.data.process='scene'
  const initial=item.data.history[0].settings
  initial.hueSatMap=true
  await assert.rejects(packProject(item,file),/settings/)
  initial.cameraProfile='embedded'
  initial.hueSatMap=1
  await assert.rejects(packProject(item,file),/settings/)
  initial.hueSatMap=true
  const style=styleFrom(initial)
  assert.equal(style.hueSatMap,undefined)
  assert.equal(style.cameraProfile,undefined)
  assert.equal(applyStyle(defaults(),initial).hueSatMap,false)
  assert.equal(applyStyle({...initial},defaults()).hueSatMap,true)
})

test('Projects link DCPs by exact hash across all revisions without publishing profile data',async()=>{
  const item=photo()
  item.data.process='scene'
  item.data.history[0].settings.cameraProfile='embedded'
  const dcp=new Blob([profileFixture(mapTags())])
  const {id,profile}=await prepareProfile(dcp,'Luma Generated RGGB')
  record(item.data,{...defaults(),cameraProfile:id,hueSatMap:true,kelvin:3400,wbTint:-12},'DCP')
  record(item.data,{...defaults(),cameraProfile:id,kelvin:4500},'White balance')
  item.data.cursor=0
  await assert.rejects(packProject(item,file),/DCP/)
  try {
    cameraProfiles.set(id,{...profile,hueSatMap:null})
    await assert.rejects(packProject(item,file),/HueSatMap/)
    cameraProfiles.set(id,profile)
    for (const sidecar of [true,false]) {
      const blob=await packProject(item,file,sidecar)
      const restored=await readProject(blob)
      assert.deepEqual(restored.profiles,[{id,name:profile.name}])
      assert.deepEqual(restored.data,item.data)
      assert.doesNotMatch(await blob.text(),/colorMatrices|forwardMatrices|Luma Generated RGGB|"dims"|"encoding"/)
      assert.equal(blob.size,44+new DataView(await blob.slice(0,44).arrayBuffer()).getUint32(8,true)+(sidecar?0:file.size))
      for (const profiles of [[],[{id:'0'.repeat(64),name:'Wrong'}],[{id,...profile}]]) {
        const damaged=await rewriteManifest(blob,manifest=>{manifest.profiles=profiles})
        await assert.rejects(readProject(damaged),/damaged/)
      }
    }
  } finally { cameraProfiles.delete(id) }
})

test('New RAW detail survives projects while previous renderers keep classic filtering',async()=>{
  const item=photo()
  item.data.process='scene'
  const classic={...defaults(),denoise:42,sharpen:30}
  record(item.data,classic,'Classic detail')
  const legacy=await rewriteManifest(await packProject(item,file),manifest=>{
    manifest.renderer=4
    for(const {settings} of manifest.data.history) {
      for(const name of ['rawDetail','colorNoise','noiseDetail'])delete settings[name]
    }
  })
  const restored=await restoreProject(library,await readProject(legacy))
  assert.deepEqual(restored.data,item.data)
  const next={...classic,rawDetail:true,colorNoise:64,noiseDetail:29,radius:1.3,masking:65,noiseScale:48,protectSkin:true}
  record(item.data,next,'Adaptive detail')
  item.data.cursor=1
  const sidecar=await packProject(item,file,true)
  assert.deepEqual((await readProject(sidecar)).data,item.data)
  assert.equal(styleFrom(next).rawDetail,undefined)
  assert.equal(applyStyle({...next},classic).rawDetail,true)
  assert.equal(applyStyle({...classic},next).rawDetail,false)
  await assert.rejects(readProject(await rewriteManifest(sidecar,m=>{m.renderer=4})),/damaged/)
  await assert.rejects(readProject(await rewriteManifest(sidecar,m=>{m.renderer=5})),/damaged/)
  const adaptive=await rewriteManifest(await packProject(item,file),m=>{
    m.renderer=5
    for(const {settings} of m.data.history){
      delete settings.noiseScale
      delete settings.protectSkin
    }
  })
  const restoredV5=await restoreProject(library,await readProject(adaptive))
  assert.deepEqual(restoredV5.data.history[2].settings,{...next,noiseScale:0,protectSkin:false})
  for(const [field,value] of [['noiseDetail',101],['colorNoise',-1],['rawDetail',1],['radius',4],['protectSkin',1],['noiseScale',101]]) {
    const invalid=await rewriteManifest(sidecar,m=>{m.data.history[2].settings[field]=value})
    await assert.rejects(readProject(invalid),/settings/)
  }
  item.data.process='p3'
  await assert.rejects(packProject(item,file),/settings/)
})

test('Protect skin keeps v6 history until a new adjustment opts into refinement',async()=>{
  const item=photo()
  item.data.process='scene'
  const old={...defaults(),rawDetail:true,denoise:50,protectSkin:true}
  record(item.data,old,'Protect skin')
  const v6=await rewriteManifest(await packProject(item,file),m=>{
    m.renderer=6
    for(const {settings} of m.data.history)delete settings.skinRefine
  })
  const restored=await restoreProject(library,await readProject(v6))
  assert.deepEqual(restored.data.history[1].settings,old)
  const next={...old,skinRefine:true}
  record(restored.data,next,'Auto detail')
  const sidecar=await packProject({...item,data:restored.data},file,true)
  assert.deepEqual((await readProject(sidecar)).data,restored.data)
  assert.deepEqual(applyStyle({...old},styleFrom(next)),next)
  await assert.rejects(readProject(await rewriteManifest(sidecar,m=>{m.renderer=6})),/damaged/)
  const invalid=await rewriteManifest(sidecar,m=>{m.data.history[2].settings.skinRefine=1})
  await assert.rejects(readProject(invalid),/settings/)
})

test('Texture recovery is explicit, versioned and confined to a Skin point',async()=>{
  const item=photo(),s=defaults()
  const p={...newPoint([103,51,25],true),space:'display-p3',recoverTexture:true}
  s.points=[p]
  record(item.data,s,'Recover skin texture')
  const blob=await packProject(item,file)
  assert.deepEqual((await readProject(blob)).data.history[1].settings.points[0],p)
  await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=7})),/damaged/)
  for(const step of [{skin:false},{recoverTexture:'yes'}]){
    const bad=await rewriteManifest(blob,m=>Object.assign(m.data.history[1].settings.points[0],step))
    await assert.rejects(readProject(bad),/Invalid editing/)
  }
})

test('Renderer 10 keeps raster precision explicit and rejects mislabeled projects',async()=>{
  for(const process of ['rgb16','p3-16']){
    const item=photo()
    item.data.process=process
    const blob=await packProject(item,file)
    assert.equal((await readProject(blob)).data.process,process)
    await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=9})),/damaged/)
  }
})

test('Renderer 9 requires a camera profile for its optional rendering stages',async()=>{
  const item=photo()
  item.data.process='scene'
  const blob=await packProject(item,file)
  for(const field of ['profileLook','profileTone','profileExposure']){
    const invalid=await rewriteManifest(blob,m=>{m.data.history[0].settings[field]=true})
    await assert.rejects(readProject(invalid),/Invalid editing/)
    const old=await rewriteManifest(blob,m=>{
      m.renderer=8
      Object.assign(m.data.history[0].settings,{cameraProfile:'embedded',[field]:true})
    })
    await assert.rejects(readProject(old),/damaged/)
  }
})

test('Renderer 11 rejects paths presented as earlier spot repairs',async()=>{
  const item=photo()
  const h={x:.4,y:.5,sx:.3,sy:.6,radius:2,feather:30,opacity:100,enabled:true,match:100,
    path:[[.3,.5],[.5,.5]],mode:'auto'}
  record(item.data,{...defaults(),heals:[h]},'Add patch')
  const fileWithPath=await packProject(item,file)
  await assert.rejects(readProject(await rewriteManifest(fileWithPath,m=>{m.renderer=10})),/damaged/)
})

test('Wire detail belongs only to new patches, including history before an undo',async()=>{
  const item=photo()
  const h={x:.4,y:.5,sx:.3,sy:.6,radius:2,feather:30,opacity:100,enabled:true,match:100,
    path:[[.3,.5],[.5,.5]],mode:'auto',wireDetail:true}
  record(item.data,{...defaults(),heals:[h]},'Wire detail')
  item.data.cursor=0
  const packed=await packProject(item,file)
  assert.deepEqual((await readProject(packed)).data.history[1].settings.heals,[h])
  await assert.rejects(readProject(await rewriteManifest(packed,m=>{m.renderer=17})),/damaged/)
  const invalid=fn=>rewriteManifest(packed,m=>fn(m.data.history[1].settings.heals[0]))
  await assert.rejects(readProject(await invalid(p=>p.wireDetail=1)),/settings/)
  await assert.rejects(readProject(await invalid(p=>{delete p.path;delete p.mode})),/settings/)
})

test('Faint wire estimates survive undo, sidecar and project transfer from renderer 20',async()=>{
  const item=photo()
  const patch={x:.4,y:.5,sx:.3,sy:.6,radius:2,feather:30,opacity:100,enabled:true,match:100,
    path:[[.3,.5],[.5,.5]],mode:'auto',wireDetail:true,wireSignal:[.9,-.02,.12]}
  record(item.data,{...defaults(),heals:[patch]},'Add patch')
  item.data.cursor=0
  for(const sidecar of [false,true]){
    const packed=await packProject(item,file,sidecar)
    assert.deepEqual((await readProject(packed)).data.history[1].settings.heals,[patch])
    await assert.rejects(readProject(await rewriteManifest(packed,m=>{m.renderer=19})),/damaged/)
    for(const change of [{wireSignal:[]},{wireSignal:[.5,0,1]},{mode:'clone'},{wireDetail:false}]){
      const invalid=await rewriteManifest(packed,m=>Object.assign(m.data.history[1].settings.heals[0],change))
      await assert.rejects(readProject(invalid),/settings/)
    }
  }
})

test('Measured wire profiles survive project, sidecar and redo with renderer 22',async()=>{
  const item=photo()
  const repair={x:.4,y:.5,sx:.3,sy:.6,radius:2,feather:22,opacity:100,enabled:true,match:90,
    path:[[.3,.5],[.5,.5]],mode:'auto',wireDetail:true,wireSignal:[.95,.22,.87,1.05]}
  record(item.data,{...defaults(),heals:[repair]},'Find wires')
  item.data.cursor=0
  for(const sidecar of [false,true]){
    const blob=await packProject(item,file,sidecar)
    assert.deepEqual((await readProject(blob)).data.history[1].settings.heals,[repair])
    await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=21})),/damaged/)
    const invalid=await rewriteManifest(blob,m=>{m.data.history[1].settings.heals[0].wireSignal[3]=-1})
    await assert.rejects(readProject(invalid),/settings/)
  }
})

test('Portable sky settings require a compatible renderer and a valid brush mask',async()=>{
  const {newSky}=await import('../lib/sky.js')
  const item=photo(),s=defaults()
  s.masks.push(newMask('brush',s.crop))
  s.sky=newSky(0,'blue')
  record(item.data,s,'Replace sky')
  const blob=await packProject(item,file)
  await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=11})),/damaged/)
  for(const invalid of [{source:'https://example.com'},{mask:1},{source:6},{amount:200}]){
    const bad=await rewriteManifest(blob,m=>Object.assign(m.data.history[1].settings.sky,invalid))
    await assert.rejects(readProject(bad),/damaged|Invalid editing/)
  }
})

test('Old linear histories keep channel recovery until an explicit, reversible upgrade',async()=>{
  const {preserveRecovery}=await import('../lib/settings.js')
  const item=photo()
  item.data.process='scene'
  record(item.data,{...defaults(),reconstruction:87},'Reconstruct channels')
  item.data.cursor=0
  const blob=await packProject(item,file)
  const v12=await rewriteManifest(blob,m=>{
    m.renderer=12
    for(const {settings} of m.data.history)delete settings.recoveryLegacy
  })
  const old=await readProject(v12)
  assert.ok(old.data.history.every(({settings})=>settings.recoveryLegacy))
  const reopened=await restoreProject(library,old)
  assert.equal(reopened.data.cursor,0)
  reopened.data.cursor=1
  const legacy=reopened.data.history[1].settings
  assert.equal(styleFrom(legacy).recoveryLegacy,undefined)
  assert.equal(applyStyle({...legacy},defaults()).recoveryLegacy,true)
  assert.equal(applyStyle(defaults(),legacy).recoveryLegacy,false)
  record(reopened.data,{...legacy,recoveryLegacy:false},'Update channel recovery')
  const packed=await packProject({...item,data:reopened.data},file,true)
  const roundtrip=await readProject(packed)
  preserveRecovery(roundtrip.data)
  assert.deepEqual(roundtrip.data.history.map(({settings})=>settings.recoveryLegacy),[true,true,false])
  const invalid=await rewriteManifest(blob,m=>m.data.history[0].settings.recoveryLegacy=1)
  await assert.rejects(readProject(invalid),/settings/)
})

test('A LUT with identical coefficients and different primaries remains a separate look',async()=>{
  const item=photo()
  const id='primaries'
  const table={id,size:2,name:'Blue',data:new Float32Array(24).fill(.2),min:[0,0,0],max:[1,1,1]}
  record(item.data,{...defaults(),lutId:id},'LUT')
  try{
    for(const space of ['srgb','display-p3']){
      cubes.set(id,{...table,space})
      const packed=await packProject(item,file,true)
      const project=await readProject(packed)
      assert.equal(project.tables[0].space,space)
      assert.equal((await restoreProject(library,project,file)).tables.length,0)
      for(const other of [undefined,space==='srgb'?'display-p3':'srgb']){
        cubes.set(id,{...table,space:other})
        const copy=await restoreProject(library,project,file)
        assert.notEqual(copy.tables[0].id,id)
        assert.equal(copy.tables[0].space,space)
        assert.equal(copy.data.history[1].settings.lutId,copy.tables[0].id)
      }
      await assert.rejects(readProject(await rewriteManifest(packed,m=>{m.renderer=13})),/damaged/)
      const invalid=await rewriteManifest(packed,m=>{m.tables[0].space='camera'})
      await assert.rejects(readProject(invalid),/damaged/)
    }
  }finally{cubes.delete(id)}
})

test('Signal-aware noise reduction is explicit and reversible',async()=>{
  const item=photo()
  item.data.process='scene'
  record(item.data,{...defaults(),rawDetail:true,denoise:65,signalDetail:true},'Auto detail')
  const blob=await packProject(item,file)
  const {data}=await readProject(blob)
  assert.deepEqual(data.history.map(h=>h.settings.signalDetail),[false,true])
  await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=14})),/damaged/)
  const bad=await rewriteManifest(blob,m=>m.data.history[1].settings.signalDetail=1)
  await assert.rejects(readProject(bad),/settings/)
})

test('Learned RAW noise reduction is opt-in and requires renderer 21',async()=>{
  const item=photo()
  item.data.process='scene'
  const off={...defaults(),rawDetail:true,denoise:50}
  record(item.data,off,'Luminance')
  record(item.data,{...off,aiDenoise:true},'AI denoise')
  for(const sidecar of [false,true]){
    const saved=await packProject(item,file,sidecar)
    const {data}=await readProject(saved)
    assert.deepEqual(data.history.map(h=>h.settings.aiDenoise),[false,false,true])
    await assert.rejects(readProject(await rewriteManifest(saved,m=>m.renderer=20)),/damaged/)
    const legacy=await rewriteManifest(saved,m=>{
      m.renderer=20
      for(const h of m.data.history)delete h.settings.aiDenoise
    })
    assert.ok((await restoreProject(library,await readProject(legacy),file)).data.history.every(h=>h.settings.aiDenoise===false))
    const bad=await rewriteManifest(saved,m=>m.data.history[1].settings.aiDenoise=1)
    await assert.rejects(readProject(bad),/settings/)
  }
})

test('Version 15 cannot falsely label a linked mask as a stand-alone shape',async()=>{
  const item=photo(),s=defaults()
  s.masks=[newMask('radial',s.crop),newMask('linear',s.crop)]
  s.masks[0].links=[{op:'intersect',index:1}]
  record(item.data,s,'Intersect')
  const blob=await packProject(item,file)
  await assert.rejects(readProject(await rewriteManifest(blob,m=>{m.renderer=15})),/damaged/)
})

test('Photo-anchored masks round-trip beside legacy masks and require renderer 19',async()=>{
  const item=photo(),s=defaults()
  const mask=newMask('brush',s.crop)
  const legacy={...mask}
  delete legacy.anchor
  s.masks=[mask,legacy]
  s.straighten=12
  record(item.data,s,'Select and straighten')
  const packed=await packProject(item,file)
  const loaded=await readProject(packed)
  assert.deepEqual(loaded.data.history[1].settings.masks.map(m=>m.anchor),['photo',undefined])
  await assert.rejects(readProject(await rewriteManifest(packed,m=>{m.renderer=18})),/damaged/)
  const invalid=await rewriteManifest(packed,m=>{
    m.data.history[1].settings.masks[0].anchor='unknown'
  })
  await assert.rejects(readProject(invalid),/settings/)
})
