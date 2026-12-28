// Stress the sequence of incremental additions, not just a single bulk import.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function run(){
  const {createDocument,createHistory,activeLayer,addLayer,updateLayer,openComposition}=await import('/lib/compose/document.js')
  const {assetSize}=await import('/lib/compose/archive.js')
  const {prepare,newImage,discardUnused}=await import('/ui/compose/media.js')
  const {createMask,maskBlob}=await import('/lib/compose/selection.js')
  const {stroke}=await import('/ui/compose/masks.js')
  const {signal}=new AbortController()
  const photos=await Promise.all(Array.from({length:8},async(_,i)=>(await fetch('/assets/photos/'+(i+1)+'.jpg')).blob()))
  const sources=new Map()
  const pixels=()=>[...sources.values()].reduce((n,src)=>n+src.width*src.height,0)
  const createLayer=i=>newImage(new Blob([photos[i%8]],{type:'image/jpeg'}),'Image '+i)
  const mask=createMask(2400,1800,true)
  const ctx=mask.getContext('2d')
  // A one-pixel line far from the stroke catches unintended mask resampling.
  ctx.clearRect(12,0,1,mask.height)
  const initial=createDocument(await createLayer(0))
  const original=updateLayer(initial,initial.activeId,{mask:await maskBlob(mask)})
  const history=createHistory(original)
  let peak=0,added=0
  async function show(next){
    await prepare(sources,next,signal)
    discardUnused(sources,next)
    peak=Math.max(peak,pixels())
  }
  await show(original)
  const firstWidth=sources.get(original.layers[0].asset).width
  for(let i=1;i<32;i++){
    const next=history.commit(addLayer(history.current,await createLayer(i)))
    const t=performance.now()
    await show(next)
    added+=performance.now()-t
  }
  const stats={count:sources.size,peakPixels:peak,finalPixels:pixels(),ms:Math.round(added)}
  const store=await openComposition('large')
  await store.save(history.current)
  await store.close()
  while(history.canUndo)await show(history.undo())
  stats.initialWidth=firstWidth
  stats.undoWidth=sources.get(original.layers[0].asset).width
  discardUnused(sources)
  const loaded=await openComposition('large')
  const doc=loaded.doc
  await show(doc)
  stats.reopenPixels=pixels()
  const output=new Map(),decode=window.createImageBitmap
  stats.overBudgetDecodes=0
  window.createImageBitmap=async()=>{
    stats.overBudgetDecodes++
    return {width:1,height:1,close(){}}
  }
  try{await prepare(output,doc,signal,true)}
  catch(error){stats.overBudgetRejected=/too much memory/.test(error.message)}
  finally{window.createImageBitmap=decode}
  const shared={...doc,layers:doc.layers.map(l=>({...l,asset:doc.layers[1].asset}))}
  await prepare(output,shared,signal,true)
  stats.sharedResources=output.size
  discardUnused(output)
  await prepare(output,doc,signal,true,256)
  stats.smallExportCount=output.size
  discardUnused(output)
  const timeline=createHistory({...doc,activeId:doc.layers[0].id})
  const s={
    sources,get doc(){return timeline.current},get layer(){return activeLayer(timeline.current)},
    board:{paint(){}},prefs:{radius:48,hardness:90,flow:100},
    async run(label,task){await task(signal)},
    async load(next){await show(next);timeline.commit(next)}
  }
  stats.maskPreview=sources.get(s.layer.mask).width
  for(let i=0;i<4;i++){
    const operation=stroke(s,{x:.25,y:.25+i*.1},1,true)
    operation.draw({x:.75,y:.25+i*.1})
    await operation.finish(false)
  }
  stats.maskWidth=(await assetSize(s.layer.mask)).width
  const bitmap=await createImageBitmap(s.layer.mask)
  ctx.clearRect(0,0,mask.width,mask.height)
  ctx.drawImage(bitmap,0,0)
  bitmap.close()
  const alpha=(x,y)=>ctx.getImageData(x,y,1,1).data[3]
  stats.detail=[alpha(11,0),alpha(12,0),alpha(13,0)]
  stats.stroke=alpha(1024,384)
  discardUnused(sources)
  await loaded.remove()
  await loaded.close()
  return stats
}

for(const kind of ['chrome','webkit']){
  const browser=kind==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    await page.goto(origin+'/credits/')
    const stats=await page.evaluate(run)
    console.log(kind,stats)
    assert.equal(stats.count,33)
    assert.ok(stats.peakPixels<=36e6)
    assert.equal(stats.initialWidth,stats.undoWidth)
    assert.equal(stats.finalPixels,stats.reopenPixels)
    assert.ok(stats.overBudgetRejected)
    assert.equal(stats.overBudgetDecodes,0)
    assert.equal(stats.sharedResources,2)
    assert.equal(stats.smallExportCount,33)
    assert.equal(stats.maskWidth,2048)
    assert.deepEqual(stats.detail,[255,0,255])
    assert.equal(stats.stroke,0)
  }finally{await browser.close()}
}
