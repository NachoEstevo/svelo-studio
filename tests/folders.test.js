import assert from 'node:assert/strict'
import test from 'node:test'
import {scanFolder} from '../lib/folders.js'
import {isPhotoFile} from '../lib/photo-file.js'

const library={photos:[]}
const file=(name,bytes=name,options)=>new File([bytes],name,options)
const entry=photo=>({kind:'file',name:photo.name,getFile:async()=>photo})
const directory=(name,...entries)=>({kind:'directory',name,async *values(){yield* entries}})
const missing={kind:'file',name:'missing.CR3',getFile:async()=>{throw Error('Removed')}}
const locked={kind:'directory',name:'Hidden',async *values(){throw Error('Denied')}}
const paths=result=>result.items.map(item=>item.path)

test('Picker and regular import share supported raster and RAW rules',()=>{
  for (const ext of ['jpg','jpeg','PNG','tif','tiff','WEBP','avif','heic','heif','cr3','ARW','RAF','DNG']) {
    assert.ok(isPhotoFile(file('test.'+ext)))
  }
  for (const ext of ['svelo','svelo-shoot','cube','dcp','svg','exe','gif','mov','txt']) {
    assert.equal(isPhotoFile(file('test.'+ext)),false)
  }
  assert.ok(isPhotoFile(file('picture','data',{type:'image/jpeg'})))
})

test('A recursive read skips hidden items and isolates inaccessible subfolders',async()=>{
  const root=directory('Trip',
    directory('A',entry(file('10.JPG')),entry(file('2.JPG')),missing),
    directory('.trash',entry(file('1.jpg'))),entry(file('x.xmp')),
    entry(file('empty.raw','')),locked,entry(file('Z.raf')))
  const result=await scanFolder(root,library)
  assert.deepEqual(paths(result),['A/2.JPG','A/10.JPG','Z.raf'])
  assert.equal(result.skipped,2)
  assert.equal(result.unreadable,2)
  await assert.rejects(scanFolder(locked,library),/Denied/)
})

test('FileList fallback preserves readable subpaths and ignores AppleDouble entries',async()=>{
  const files=['A/name.jpg','B/name.jpg','__MACOSX/._name.jpg','.trash/file.jpg','A/.hidden.jpg']
    .map(name=>Object.assign(file(name.split('/').at(-1),name),{webkitRelativePath:'Trip/'+name}))
  assert.deepEqual(paths(await scanFolder(files,library)),['A/name.jpg','B/name.jpg'])
})

test('Duplicates use the original bytes across filenames. Same name and size can still be new.',async()=>{
  const first=file('a.jpg','1234')
  const other=file('a.jpg','1235')
  const untouched=file('solo.jpg','unique length')
  untouched.slice=()=>assert.fail('Unique sizes should skip I/O')
  const photos=[{id:1,name:'renamed.jpg',originalSize:4},{id:2,name:'other.jpg',originalSize:9000},
    {demo:true,name:'a.jpg'}]
  let reads=0
  const stored={photos,original:async id=>{reads++;assert.equal(id,1);return first}}
  const result=await scanFolder([first,other,untouched,file('copy.jpg',other)],stored)
  assert.equal(result.existing,1)
  assert.deepEqual(result.existingIds,[1])
  assert.equal(result.duplicates,1)
  assert.deepEqual(paths(result),['a.jpg','solo.jpg'])
  assert.equal(result.items[0].file,other)
  assert.equal((await scanFolder([first],stored)).existing,1)
  assert.equal(reads,1)
  photos.splice(0,1)
  assert.deepEqual(paths(await scanFolder([first],stored)),['a.jpg'])
})

test('Older records match names before comparing all blocks, including a trailing byte',async()=>{
  const original=file('PHOTO.DNG',new Uint8Array(8*1024*1024+1))
  const changed=file('photo.dng',new Blob([original.slice(0,-1),'!']))
  const stored={photos:[{id:'old',name:'Photo.dng'}],original:async()=>original}
  const result=await scanFolder([original,changed],stored)
  assert.deepEqual(paths(result),['photo.dng'])
  assert.equal(result.existing,1)
})

test('Unavailable local originals leave the decision to the user. Abort stops the scan.',async()=>{
  const item=file('a.JPG')
  const stored={photos:[{name:item.name}],original:async()=>{throw Error('gone')}}
  const result=await scanFolder([item],stored)
  assert.equal(result.unchecked,1)
  assert.deepEqual(paths(result),['a.JPG'])
  const controller=new AbortController()
  await assert.rejects(scanFolder([item,item],library,{
    signal:controller.signal,onProgress:()=>controller.abort()
  }),{name:'AbortError'})
})
