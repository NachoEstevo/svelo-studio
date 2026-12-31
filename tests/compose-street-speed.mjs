// Serve the previous revision on REFERENCE_PORT and this one on PORT.
// REPAIR_COCO=/path/to/val2017 node tests/compose-street-speed.mjs chrome
// STREET_DETECT=1 measures one selection per revision with annotated boxes.
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {samples} from './compose-street-sets.mjs'
import {streetInput} from './compose-street-input.mjs'

const {PLAYWRIGHT,PORT,REFERENCE_PORT,REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT}=process.env
const ports=[Number(REFERENCE_PORT),Number(PORT)]
assert.ok(dir&&ports.every(p=>p>0)&&ports[0]!==ports[1])
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const {annotations}=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json')))
const byId=new Map(annotations.map(a=>[a.id,a]))
const engine=process.argv[2]||'chrome'
const detect=process.env.STREET_DETECT==='1'
assert.ok(['chrome','webkit'].includes(engine))

async function prepare(input){
  const {source,mask}=await window.streetInput(input)
  const {repair}=await import('/render/compose/heal-patch.js')
  window.measure=async()=>{
    const t=performance.now()
    const out=await repair(source,mask,{margin:3,generate:true})
    const elapsed=performance.now()-t
    if(!out.pixels.length)throw Error('Missing repair')
    return elapsed
  }
}
async function prepareBox({id,box}){
  const {removalSubject}=await import('/lib/compose/remove-subject.js')
  const asset=await (await fetch('/street/'+id)).blob()
  window.bitmap?.close()
  const source=window.bitmap=await createImageBitmap(asset)
  const {width,height}=source
  const prompt={removal:true,box:box.map((v,i)=>v/(i%2?height:width))}
  window.measure=async()=>{
    const controller=new AbortController()
    const t=performance.now()
    let mask
    try{
      mask=(await removalSubject(source,asset,prompt,{width,height},3,controller.signal)).mask
    }catch(error){
      // A valid box need not resolve to a subject. Count the attempt and
      // retain its latency, but never hide worker, decoder or timeout errors.
      if(error.message==='Click closer to the center of the subject.')
        return {elapsed:performance.now()-t,miss:true}
      throw error
    }
    const elapsed=performance.now()-t
    if(!mask.width||!mask.height)throw Error('Missing mask')
    mask.width=mask.height=0
    return {elapsed,miss:false}
  }
}
const quantile=(list,p)=>list.slice().sort((a,b)=>a-b)[Math.ceil(list.length*p)-1]
function stats(rows){
  return ['previous','current'].map((name,i)=>{
    const times=rows.map(r=>quantile(r.ms[i],.5))
    return {name,n:times.length,misses:detect?rows.filter(r=>r.misses[i]).length:undefined,
      median:quantile(times,.5),p95:quantile(times,.95),
      mean:+(times.reduce((a,b)=>a+b)/times.length).toFixed(3)}
  })
}
const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const pages=[]
  for(const port of ports){
    const url='http://127.0.0.1:'+port
    const page=await browser.newPage()
    await page.goto(url+'/credits/')
    await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
    await page.addScriptTag({content:'window.streetInput='+streetInput.toString()})
    await page.route(url+'/street/*',route=>{
      const id=new URL(route.request().url()).pathname.split('/').at(-1)
      return route.fulfill({path:join(dir,id.padStart(12,'0')+'.jpg')})
    })
    pages.push(page)
  }
  const rows=[]
  // Default to the historical 300. Pass blind for 360 or confirm for 440.
  const end=process.argv[3]||'extra'
  const expected={extra:300,blind:360,confirm:440}
  assert.ok(Object.hasOwn(expected,end))
  for(const [group,entries] of Object.entries(samples)){
    for(const [id,key] of entries){
      const a=byId.get(key)
      assert.equal(a.image_id,id)
      await Promise.all(pages.map(p=>detect?p.evaluate(prepareBox,{id,box:a.bbox}):
        p.evaluate(prepare,{id,polygons:a.segmentation})))
      const ms=[[],[]],misses=detect?[false,false]:undefined
      // Each detector call launches its own worker. Alternate order between
      // photos. For warm fills, alternate between consecutive pairs as well.
      for(let t=rows.length?0:detect?-1:-8;t<(detect?1:6);t++){
        for(const i of ((t+rows.length)%2?[1,0]:[0,1])){
          const time=await pages[i].evaluate(()=>window.measure())
          if(t>=0){
            if(detect)misses[i]=time.miss
            ms[i].push(detect?time.elapsed:time)
          }
        }
      }
      rows.push({id,group,ms,misses})
    }
    console.log(engine,group,JSON.stringify(stats(rows.filter(r=>r.group===group))))
    if(group===end)break
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,expected[end])
  for(const [name,set] of [['original',rows.slice(0,80)],['regression',rows.slice(0,300)],['all',rows]]){
    console.log(engine,name,JSON.stringify(stats(set)))
  }
  const prefix=detect?'detect-':'speed-'
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,prefix+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
