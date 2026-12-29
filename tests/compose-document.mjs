// Local integration test. Disposable browser profiles keep test documents
// outside the user's library. --stress uses one synthetic 24 MP JPEG.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const stress=process.argv.includes('--stress')

async function exercise(big) {
  const {openComposition,hasComposition,removeComposition,compositionIds,createDocument,createLayer,
    updateLayer,duplicateLayer,removeLayer,createHistory,packComposition,readComposition}=await import('/lib/compose/document.js')
  const {prepare,discardUnused,newImage}=await import('/ui/compose/media.js')
  const {pngChunk}=await import('/lib/png16.js')
  const {exifBlock}=await import('/lib/exif.js')
  const {assetSize}=await import('/lib/compose/archive.js')
  const {signal}=new AbortController()
  const assert=(ok,message)=>{if(!ok)throw Error(message)}
  const expectFailure=async (op,message)=>{
    try{await op()}catch(error){assert(message.test(error.message),error.message);return}
    throw Error('Expected a write failure')
  }
  const estimate=async()=>Math.round((await navigator.storage.estimate())?.usage||0)
  const start=await estimate()
  const asset=await (await fetch('/assets/photos/2.jpg')).blob()
  const image=await createImageBitmap(asset)
  const canvas=document.createElement('canvas')
  canvas.width=big?6000:300
  canvas.height=big?4000:200
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
  image.close()
  const encode=type=>new Promise(resolve=>canvas.toBlob(resolve,type,.98))
  const jpeg=await encode('image/jpeg')
  const {width,height}=await assetSize(jpeg)
  assert(width===canvas.width&&height===canvas.height,'JPEG dimensions')
  canvas.width=canvas.height=64
  const mask=await encode('image/png')
  const webp=await encode('image/webp')
  if(webp.type==='image/webp')assert((await assetSize(webp)).height===64,'WebP dimensions')
  canvas.width=128
  canvas.height=40
  const png=await encode('image/png')
  const rotate=pngChunk('eXIf',Uint8Array.of(73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0))
  canvas.width=canvas.height=0
  let reads=0,writes=0,decodes=0,commits=0,interrupt=false
  const bitmap=window.createImageBitmap
  window.createImageBitmap=function(...args){decodes++;return bitmap(...args)}
  const plain=await newImage(new File([png],'plain.png',{type:png.type}),'Plain')
  assert(!decodes&&plain.width===128&&plain.height===40,'plain PNG should skip extra decode')
  // WebKit already emits color metadata in its own eXIf chunk.
  const old=exifBlock(new DataView(await png.arrayBuffer()))
  const parts=old?[png.slice(0,old[0]-8),rotate,png.slice(old[0]+old[1]+4)]:[png.slice(0,33),rotate,png.slice(33)]
  const portrait=new File(parts,'vertical.png',{type:png.type})
  const rotated=await newImage(portrait,portrait.name)
  const decodedPortrait=new Map()
  await prepare(decodedPortrait,createDocument(rotated),signal)
  const raster=decodedPortrait.get(rotated.asset)
  assert(rotated.width===40&&rotated.height===128&&raster.width===40&&raster.height===128,'PNG eXIf aspect ratio')
  discardUnused(decodedPortrait)
  const read=Blob.prototype.arrayBuffer
  Blob.prototype.arrayBuffer=function(){
    if(this===jpeg)reads++
    return read.call(this)
  }
  for(const op of ['add','put']){
    const write=IDBObjectStore.prototype[op]
    IDBObjectStore.prototype[op]=function(...args){
      const req=write.apply(this,args)
      if(this.name==='assets')writes++
      if(this.name==='documents'){
        commits++
        if(interrupt)this.transaction.abort()
      }
      return req
    }
  }
  const id='a',initial=createDocument(createLayer('image',{asset:jpeg,width,height,id:'base'}))
  const edit=createHistory(initial)
  const store=await openComposition(id)
  assert(!store.doc&&!await hasComposition(id)&&!(await compositionIds()).size,'new document')
  const sources=new Map()
  await prepare(sources,initial,signal)
  const decoded=decodes
  const t0=performance.now()
  await store.save(initial)
  const firstMs=performance.now()-t0
  assert(reads===1&&writes===1&&await hasComposition(id),'first write')
  const ids=await compositionIds()
  assert(ids instanceof Set&&ids.size===1&&ids.has(id),'list composition IDs')
  const copy=edit.commit(duplicateLayer(initial,'base'))
  assert(copy.layers[0].asset===copy.layers[1].asset,'shared source')
  await store.save(copy)
  const t1=performance.now()
  for(let i=0;i<30;i++){
    const doc=edit.commit(updateLayer(edit.current,copy.activeId,{opacity:(i+1)/31}))
    await prepare(sources,doc,signal)
    await store.save(doc)
  }
  const changesMs=performance.now()-t1
  assert(reads===1&&writes===1&&decodes===decoded&&sources.size===1&&commits===32,'unexpected asset churn')
  const working=[...sources.values()][0]
  const report={pixels:width*height,jpegBytes:jpeg.size,assetReads:reads,assetWrites:writes,totalCommits:commits,
    repeatDecodes:decodes-decoded,proxyRGBABytes:working.width*working.height*4,firstMs,changesMs,
    siteGrowth:(await estimate())-start}
  const packStart=performance.now()
  const project=await packComposition(edit.current)
  report.packMs=performance.now()-packStart
  report.archiveBytes=project.size
  const readStart=performance.now()
  const portable=await readComposition(project)
  report.readMs=performance.now()-readStart
  assert(project.size<jpeg.size+4096&&portable.layers[0].asset===portable.layers[1].asset,'archive deduplication')
  const revision=await readComposition(project,{reuse:edit.current})
  await prepare(sources,revision,signal)
  await store.save(revision)
  assert(revision.layers[0].asset===jpeg&&writes===1&&decodes===decoded,'reimport rewrote an identical source')
  discardUnused(sources)
  const recoverStart=performance.now()
  const other=await openComposition(id)
  report.restoreMs=performance.now()-recoverStart
  assert(other.doc.layers[1].opacity===30/31&&other.doc.layers[0].asset===other.doc.layers[1].asset,'reload')
  const next=edit.commit(updateLayer(edit.current,'base',{mask}))
  interrupt=true
  await expectFailure(()=>store.save(next),/aborted|saved|abort/i)
  interrupt=false
  const afterAbort=await openComposition(id)
  assert(!afterAbort.doc.layers[0].mask&&!store.doc.layers[0].mask,'failed transaction leaked')
  await afterAbort.close()
  await store.save(next)
  await expectFailure(()=>other.save(initial),/another tab/)
  await expectFailure(()=>other.remove(),/another tab/)
  await other.close()
  const without=edit.commit(removeLayer(next,'base'))
  await store.save(without)
  await store.save(edit.undo())
  const restored=await openComposition(id)
  assert(restored.doc.layers[0].mask?.size===mask.size,'undo must restore released mask')
  await restored.close()
  const ordered=Array.from({length:10},(_,i)=>store.save(updateLayer(next,'base',{x:i})))
  await store.close()
  await Promise.all(ordered)
  await expectFailure(()=>store.save(initial),/closed/)
  const last=await openComposition(id)
  assert(last.doc.layers[0].x===9,'save order')
  await last.remove()
  assert(!await hasComposition(id)&&!(await compositionIds()).size,'delete')
  await last.save(initial)
  await removeComposition(id)
  await expectFailure(()=>last.save(initial),/another tab/)
  await last.close()
  // Larger sources are split in the asset store. A failed replacement
  // must restore both the previous revision and every previous chunk.
  const block=16*1024*1024
  const bytes=new Uint8Array(block+3)
  bytes.set([27,53,84,206],block-1)
  const bigImage=new Blob([bytes],{type:'image/png'})
  const large=updateLayer(initial,'base',{asset:bigImage})
  const multi=await openComposition('blocks')
  const prior=writes
  await multi.save(large)
  assert(writes===prior+2,'expected two blocks for a large source')
  await multi.save(duplicateLayer(large,'base'))
  assert(writes===prior+2,'duplicate wrote the same blocks again')
  interrupt=true
  await expectFailure(()=>multi.save(initial),/aborted|saved|abort/i)
  interrupt=false
  const reopened=await openComposition('blocks')
  const loaded=reopened.doc.layers[0].asset
  assert(loaded===reopened.doc.layers[1].asset&&loaded.size===block+3,'multipart deduplication after interruption')
  const tail=Array.from(new Uint8Array(await loaded.slice(block-1).arrayBuffer()))
  assert(tail.join(',')==='27,53,84,206','asset was damaged at the block boundary')
  await reopened.close()
  await multi.save(initial)
  await multi.remove()
  await multi.close()
  const db=await new Promise(resolve=>{
    const request=indexedDB.open('svelo-compose')
    request.onsuccess=()=>resolve(request.result)
  })
  const count=await new Promise(resolve=>{
    const req=db.transaction('assets').objectStore('assets').count()
    req.onsuccess=()=>resolve(req.result)
  })
  assert(count===0,'orphaned asset records')
  db.close()
  return report
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin+'/credits/')
    const result=await page.evaluate(exercise,stress)
    assert.deepEqual(errors,[])
    console.log(engine,browser.version(),result)
  }finally{await browser.close()}
}
