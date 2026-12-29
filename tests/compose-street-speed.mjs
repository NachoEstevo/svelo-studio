// Serve the previous revision on REFERENCE_PORT and this one on PORT.
// REPAIR_COCO=/path/to/val2017 node tests/compose-street-speed.mjs chrome
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {samples} from './compose-street-samples.mjs'
import {extra} from './compose-extra-samples.mjs'
import {streetInput} from './compose-street-input.mjs'

const {PLAYWRIGHT,PORT,REFERENCE_PORT,REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT}=process.env
const ports=[Number(REFERENCE_PORT),Number(PORT)]
assert.ok(dir&&ports.every(p=>p>0)&&ports[0]!==ports[1])
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const {annotations}=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json')))
const byId=new Map(annotations.map(a=>[a.id,a]))
const engine=process.argv[2]||'chrome'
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
const quantile=(list,p)=>list.slice().sort((a,b)=>a-b)[Math.ceil(list.length*p)-1]
function stats(rows){
  return ['previous','current'].map((name,i)=>{
    const times=rows.map(r=>quantile(r.ms[i],.5))
    return {name,n:times.length,median:quantile(times,.5),p95:quantile(times,.95),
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
  for(const [group,entries] of Object.entries({...samples,extra})){
    for(const [id,key] of entries){
      const a=byId.get(key)
      assert.equal(a.image_id,id)
      await Promise.all(pages.map(p=>p.evaluate(prepare,{id,polygons:a.segmentation})))
      const ms=[[],[]]
      // Both engines get eight warm-ups. Rotate the starting tab between
      // photos and between consecutive pairs to balance cache and drift.
      for(let t=rows.length?0:-8;t<6;t++){
        for(const i of ((t+rows.length)%2?[1,0]:[0,1])){
          const time=await pages[i].evaluate(()=>window.measure())
          if(t>=0)ms[i].push(time)
        }
      }
      rows.push({id,group,ms})
    }
    console.log(engine,group,JSON.stringify(stats(rows.filter(r=>r.group===group))))
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,300)
  for(const [name,set] of [['original',rows.slice(0,80)],['held out',rows.slice(20)],['all',rows]]){
    console.log(engine,name,JSON.stringify(stats(set)))
  }
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,'speed-'+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
