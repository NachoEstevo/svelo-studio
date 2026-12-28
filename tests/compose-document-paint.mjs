import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function run(big){
  const {createDocument,createLayer,createHistory,activeLayer,openComposition,packComposition,readComposition,updateLayer}=await import('/lib/compose/document.js')
  const {assetSize}=await import('/lib/compose/archive.js')
  const {prepare,discardUnused}=await import('/ui/compose/media.js')
  const {addPaint,paintStroke,canPaint}=await import('/ui/compose/paint.js')
  const {signal}=new AbortController(),sources=new Map()
  const doc=createDocument(createLayer('fill',{width:big?6000:384,height:big?4000:256}))
  const history=createHistory(doc)
  const store=await openComposition(big?'large':'small')
  const s={
    sources,get doc(){return history.current},get layer(){return activeLayer(history.current)},
    prefs:{paintColor:'#60bbff',paintSize:32,paintOpacity:50},
    board:{paint(){}},setTool(tool){s.tool=tool},
    run:(label,task)=>task(signal),async load(next,label){
      await prepare(sources,next,signal)
      history.commit(next,label)
      discardUnused(sources,next)
    }
  }
  const assert=(ok,message)=>{if(!ok)throw Error(message)}
  const sample=document.createElement('canvas')
  sample.width=sample.height=1
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  function pixel(source,x,y){
    ctx.clearRect(0,0,1,1)
    ctx.drawImage(source,Math.floor(x*source.width),Math.floor(y*source.height),1,1,0,0,1,1)
    return ctx.getImageData(0,0,1,1).data
  }
  const alpha=(x=.5,y=.5)=>pixel(sources.get(s.layer.asset),x,y)[3]
  const originalAlpha=async asset=>{
    const src=await createImageBitmap(asset)
    try{return pixel(src,.5,.5)[3]}finally{src.close()}
  }
  assert(!canPaint(s),'a fill should never be editable as paint')
  const t0=performance.now()
  await addPaint(s)
  const createMs=performance.now()-t0
  assert(canPaint(s)&&s.tool==='paint'&&s.doc.layers[0]===doc.layers[0],'add layer above the active layer')
  assert(alpha()===0,'transparent layer')
  const blank=s.doc
  const left={x:.125,y:.5},right={x:.875,y:.5},mid={x:.5,y:.5}
  const cancelled=paintStroke(s,left,1,false)
  cancelled.draw(right)
  await cancelled.finish(true)
  assert(!s.painting&&s.doc===blank&&alpha()===0,'cancel stroke')
  const path=paintStroke(s,left,1,false)
  const t1=performance.now()
  for(let i=0;i<=100;i++)path.draw({x:.125+.75*(i/100),y:.5})
  path.draw(left)
  path.draw(right)
  const drawMs=performance.now()-t1
  const dot=pixel(s.painting,.5,.5)
  assert(Math.abs(dot[0]-96)<=2&&dot[2]===255&&Math.abs(dot[3]-128)<=1,'uniform stroke opacity '+dot)
  assert(s.doc===blank,'no commits before pointer release')
  const t2=performance.now()
  await path.finish(false)
  const commitMs=performance.now()-t2
  assert(Math.abs(alpha()-128)<=1&&alpha(.5,.2)===0,'brush touches only the intended pixels')
  const painted=s.doc
  const stats={...await assetSize(s.layer.asset),bytes:s.layer.asset.size,createMs,drawMs,commitMs}
  if(big)assert(stats.width===4096&&stats.height===2730,'proxy lost original resolution')
  await store.save(painted)
  s.prefs.paintOpacity=100
  await paintStroke(s,mid,1,true).finish(false)
  assert(alpha()===0&&Math.abs(alpha(.25,.5)-128)<=1,'single tap eraser')
  assert(history.undo()===painted&&history.undo()===blank,'one entry per stroke')
  assert(history.redo()===painted,'redo')
  assert(Math.abs(await originalAlpha(s.layer.asset)-128)<=1,'original paint PNG remained intact')
  history.commit(updateLayer(painted,s.layer.id,{locked:true}))
  assert(!canPaint(s),'locked paint')
  const copy=await readComposition(await packComposition(painted))
  assert(activeLayer(copy).paint&&Math.abs(await originalAlpha(activeLayer(copy).asset)-128)<=1,'portable paint')
  discardUnused(sources)
  await store.close()
  const reopened=await openComposition(big?'large':'small')
  assert(activeLayer(reopened.doc).paint&&Math.abs(await originalAlpha(activeLayer(reopened.doc).asset)-128)<=1,'persistent paint')
  await reopened.remove()
  await reopened.close()
  return stats
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    await page.goto(origin+'/credits/')
    await page.evaluate(run,false)
    console.log('PASS',engine,await page.evaluate(run,true))
  }finally{await browser.close()}
}
