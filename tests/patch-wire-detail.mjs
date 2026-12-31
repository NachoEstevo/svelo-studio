// Same 440 originals as patch-find-corpus. Keep that test unchanged.
// Add deterministic thin, crossing and parallel wires to measure recovery
// with real surrounding texture. Only the added wires have ground truth.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {samples} from './compose-street-sets.mjs'
import {foliage} from './patch-foliage.mjs'
import {addCables,scoreCables} from './wire-cases.mjs'
import {prepareGestures} from './wire-gestures.mjs'
const guided=process.env.WIRE_PRESET==='1'
const {PORT,REPAIR_COCO,PLAYWRIGHT,STREET_OUTPUT}=process.env
const engine=process.argv[2]||'chrome',split=process.argv[3]
assert.ok(REPAIR_COCO&&['chrome','webkit'].includes(engine))
const trees=new Map(foliage.map(([id,...box])=>[id,box]))
assert.equal(trees.size,foliage.length)
const groups=Object.entries(samples)
const ids=groups.flatMap(([,rows])=>rows.map(r=>r[0]))
assert.ok(foliage.every(([id])=>ids.includes(id)))
if(split)assert.ok(Object.hasOwn(samples,split))
const origin='http://127.0.0.1:'+Number(PORT||4173)
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')

async function measure({id,tree}){
  const {findWires}=await import('/lib/find-wires.js')
  const image=await createImageBitmap(await fetch('/street/'+id).then(r=>r.blob()))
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
  const spans=window.addCables(ctx,id,tree)
  const start=performance.now()
  const marks=window.guidedWires?window.guidedWires(canvas,spans,id):await findWires(canvas)
  const ms=performance.now()-start
  const coverage=window.scoreCables(ctx,spans,marks)
  window.renderer.setSource(canvas)
  const dirty=frame([]),result=frame(marks)
  let before=0,after=0,outside=0,leafBefore=0,leafAfter=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=4*(y*w+x)
    const dist=frame=>Math.abs(frame[k]-clean[k])+Math.abs(frame[k+1]-clean[k+1])+Math.abs(frame[k+2]-clean[k+2])
    const a=dist(dirty),b=dist(result)
    before+=a
    after+=b
    if(!a)outside+=b
    if(tree&&(x-tree[0])**2+(y-tree[1])**2<=tree[2]**2){
      leafBefore+=a
      leafAfter+=b
    }
  }
  return {id,coverage,marks:marks.length,before,after,outside,leafBefore,leafAfter,ms}
}

function report(label,rows){
  const sum=f=>rows.reduce((s,p)=>s+Number(f(p)),0)
  const hits=rows.map(r=>r.coverage.map(v=>v>=.75))
  const n=i=>hits.filter(p=>p[i]).length
  const ratio=(a,b)=>+(100*(1-sum(r=>r[b])/sum(r=>r[a]))).toFixed(2)
  const q=p=>+rows.map(r=>r.ms).sort((a,b)=>a-b)[Math.ceil(p*rows.length)-1].toFixed(2)
  console.log(engine,label,JSON.stringify({photos:rows.length,cross:n(0)+n(1),pair:n(2)+n(3),
    both:hits.filter(p=>p[2]&&p[3]).length,thin:n(4),suggestions:sum(r=>r.marks),
    better:sum(r=>r.after<r.before),worse:sum(r=>r.after>r.before),reduction:ratio('before','after'),
    outside:+(100*sum(r=>r.outside)/sum(r=>r.before)).toFixed(2),
    foliage:sum(r=>r.leafBefore>0),leafReduction:ratio('leafBefore','leafAfter'),ms:[q(.5),q(.95)]}))
}
const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(origin+'/credits/')
  await page.route(origin+'/street/*',route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({path:join(REPAIR_COCO,id.padStart(12,'0')+'.jpg')})
  })
  for(const f of [addCables,scoreCables])await page.addScriptTag({content:'window.'+f.name+'='+f.toString()})
  await page.evaluate(async()=>{
    const {createRenderer}=await import('/render/index.js')
    window.display=document.createElement('canvas')
    window.renderer=await createRenderer(window.display)
  })
  if(guided)await page.evaluate(prepareGestures)
  const rows=[]
  for(const [group,entries] of groups){
    if(split&&split!==group)continue
    for(const [id] of entries){
      const tree=trees.get(id)
      const row=await page.evaluate(measure,{id,tree})
      assert.ok(row.before>0&&(!tree||row.leafBefore>0))
      rows.push({...row,group})
    }
    report(group,rows.slice(-entries.length))
  }
  report('all',rows)
  if(!split)report('outside dev',rows.slice(samples.dev.length))
  const prefix=guided?'guided-':'detail-'
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,prefix+engine+(split?'-'+split:'')+'.json'),JSON.stringify(rows))
  await page.evaluate(()=>window.renderer.dispose())
}finally{await browser.close()}
