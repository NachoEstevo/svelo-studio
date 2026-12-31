// Measure automatic wire detection independently of hand-guided Patch.
// Set PORT and REPAIR_COCO to a running checkout and the val2017 JPEG folder.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {samples} from './compose-street-sets.mjs'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const {PORT,REPAIR_COCO,STREET_OUTPUT}=process.env
const engine=process.argv[2]||'chrome'
assert.ok(REPAIR_COCO&&['chrome','webkit'].includes(engine))
const origin='http://127.0.0.1:'+Number(PORT||4173)

async function measure(id){
  const {findWires}=await import('/lib/find-wires.js')
  const image=await createImageBitmap(await fetch('/street/'+id).then(r=>r.blob()))
  const start=performance.now(),existing=await findWires(image)
  const ms=performance.now()-start
  const canvas=document.createElement('canvas'),w=canvas.width=image.width,h=canvas.height=image.height
  const ctx=canvas.getContext('2d')
  ctx.drawImage(image,0,0)
  image.close()
  const copy=document.createElement('canvas')
  copy.width=w
  copy.height=h
  const out=copy.getContext('2d',{willReadFrequently:true})
  function frame(heals){
    window.renderer.draw({heals})
    out.drawImage(window.display,0,0)
    return out.getImageData(0,0,w,h).data
  }
  window.renderer.setSource(canvas)
  const clean=frame([])
  const lines=[.23,.48,.77].map((y,i)=>[y*h,(y+.1-.08*i)*h])
  for(const [i,[a,b]] of lines.entries()){
    ctx.beginPath()
    ctx.moveTo(0,a)
    ctx.lineTo(w,b)
    ctx.lineWidth=[1.25,2,3][i]
    ctx.strokeStyle='#18181a'
    ctx.stroke()
  }
  const marks=await findWires(canvas)
  const correct=lines.map(([a,b])=>marks.some(({path})=>Math.abs(path.at(-1)[0]-path[0][0])>.5&&
    path.every(([x,y])=>Math.abs(y*h-(a+x*(b-a)))<=2)))
  window.renderer.setSource(canvas)
  const dirty=frame([]),result=frame(marks)
  let before=0,after=0
  for(let k=0;k<dirty.length;k++){
    if(k%4===3)continue
    before+=Math.abs(dirty[k]-clean[k])
    after+=Math.abs(result[k]-clean[k])
  }
  return {id,existing:existing.length,marks:marks.length,correct,before,after,ms}
}

const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(origin+'/credits/')
  await page.route(origin+'/street/*',route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({path:join(REPAIR_COCO,id.padStart(12,'0')+'.jpg')})
  })
  await page.evaluate(async()=>{
    const {createRenderer}=await import('/render/index.js')
    window.display=document.createElement('canvas')
    window.renderer=await createRenderer(window.display)
  })
  const rows=[]
  function report(group,list){
    const sum=fn=>list.reduce((s,r)=>s+fn(r),0)
    const ms=list.map(r=>r.ms).sort((a,b)=>a-b)
    console.log(engine,group,JSON.stringify({photos:list.length,
      detections:[0,1,2].map(i=>sum(r=>+r.correct[i])),
      existing:sum(r=>r.existing),marks:sum(r=>r.marks),improved:sum(r=>+(r.after<r.before)),
      worse:sum(r=>+(r.after>r.before)),errorReduction:1-sum(r=>r.after)/sum(r=>r.before),
      median:ms[Math.ceil(.5*ms.length)-1],p95:ms[Math.ceil(.95*ms.length)-1]}))
  }
  for(const [group,entries] of Object.entries(samples)){
    for(const [id] of entries){
      const row=await page.evaluate(measure,id)
      assert.ok(row.before>0)
      rows.push({...row,group})
    }
    report(group,rows.slice(-entries.length))
  }
  report('new',rows.slice(80))
  report('all',rows)
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,'wires-'+engine+'.json'),JSON.stringify(rows))
  await page.evaluate(()=>window.renderer.dispose())
}finally{await browser.close()}
