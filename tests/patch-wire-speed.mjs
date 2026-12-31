// Serve the reference checkout on REFERENCE_PORT and the candidate on PORT.
// Alternate runs for the same photo. Time a fresh worker with its input
// preparation, and separately time a rendered result through readback.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {samples} from './compose-street-sets.mjs'
import {addCables} from './wire-cases.mjs'
import {foliage} from './patch-foliage.mjs'
import {prepareGestures} from './wire-gestures.mjs'

const {PLAYWRIGHT,PORT,REFERENCE_PORT,REPAIR_COCO,STREET_OUTPUT}=process.env
const guided=process.env.WIRE_PRESET==='1'
const ports=[Number(REFERENCE_PORT),Number(PORT)]
assert.ok(REPAIR_COCO&&ports.every(p=>p>0)&&ports[0]!==ports[1])
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const engine=process.argv[2]||'chrome'
assert.ok(['chrome','webkit'].includes(engine))
const trees=new Map(foliage.map(([id,...box])=>[id,box]))
const q=(a,p)=>[...a].sort((a,b)=>a-b)[Math.ceil(p*a.length)-1]

async function prepare({id,src,tree}){
  const bitmap=await createImageBitmap(await fetch(src).then(r=>r.blob()))
  const make=()=>{
    const canvas=document.createElement('canvas')
    canvas.width=bitmap.width
    canvas.height=bitmap.height
    canvas.getContext('2d').drawImage(bitmap,0,0)
    return canvas
  }
  const clean=make(),cables=make(),out=make().getContext('2d')
  bitmap.close()
  const spans=window.addCables(cables.getContext('2d'),id,tree)
  const {renderer,display,findWires}=window
  renderer.setSource(cables)
  window.measure=async dirty=>{
    const start=performance.now()
    const marks=window.guidedWires?window.guidedWires(cables,spans,id):await findWires(dirty?cables:clean)
    const found=performance.now()-start
    if(!dirty)return {found,count:marks.length}
    renderer.draw({heals:marks})
    out.drawImage(display,0,0)
    out.getImageData(0,0,cables.width,cables.height)
    return {found,total:performance.now()-start,count:marks.length}
  }
}

function report(group,rows){
  const summary=['previous','current'].map((name,i)=>{
    function metric(mode,key){
      const times=rows.map(row=>q(row[mode][i].map(r=>r[key]),.5))
      return [.5,.95].map(p=>+q(times,p).toFixed(2))
    }
    return {name,photos:rows.length,original:guided?undefined:metric('clean','found'),
      detail:metric('dirty','found'),throughReadback:metric('dirty','total')}
  })
  console.log(engine,group,JSON.stringify(summary))
}

const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
try{
  const pages=[]
  for(const port of ports){
    const page=await browser.newPage()
    await page.goto('http://127.0.0.1:'+port+'/credits/')
    await page.addScriptTag({content:'window.addCables='+addCables.toString()})
    await page.evaluate(async()=>{
      const {createRenderer}=await import('/render/index.js')
      window.display=document.createElement('canvas')
      window.renderer=await createRenderer(window.display)
      window.findWires=(await import('/lib/find-wires.js')).findWires
    })
    if(guided)await page.evaluate(prepareGestures)
    pages.push(page)
  }
  const rows=[]
  for(const [group,entries] of Object.entries(samples)){
    for(const [id] of entries){
      const data=readFileSync(join(REPAIR_COCO,String(id).padStart(12,'0')+'.jpg'))
      const input={id,tree:trees.get(id),src:'data:image/jpeg;base64,'+data.toString('base64')}
      await Promise.all(pages.map(p=>p.evaluate(prepare,input)))
      const row={id,group,clean:[[],[]],dirty:[[],[]]}
      for(let t=rows.length?0:-1;t<3;t++){
        for(const dirty of guided?[true]:[false,true]){
          for(const i of (rows.length+t+Number(dirty))%2?[1,0]:[0,1]){
            const sample=await pages[i].evaluate(flag=>window.measure(flag),dirty)
            assert.ok(sample.found>0&&(!dirty||sample.total>=sample.found))
            if(t>=0)row[dirty?'dirty':'clean'][i].push(sample)
          }
        }
      }
      rows.push(row)
    }
    report(group,rows.slice(-entries.length))
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,440)
  report('all',rows)
  const prefix=guided?'guided-speed-':'wire-speed-'
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,prefix+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
