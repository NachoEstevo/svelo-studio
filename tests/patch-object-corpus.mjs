// Check how much of each real small object is selected, before and after
// the margin. These photos have outlines but no unobstructed background.
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {samples} from './compose-street-sets.mjs'
import {smallObjects} from './patch-object-samples.mjs'
import {streetInput} from './compose-street-input.mjs'

const {REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT,PLAYWRIGHT,PORT}=process.env
const browserName=process.argv[2]||'chrome'
assert.ok(dir&&['chrome','webkit'].includes(browserName))
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(PORT||4173)
const {annotations}=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json')))
const byId=new Map(annotations.map(a=>[a.id,a]))
const images=new Set(Object.values(samples).flat().map(([id])=>id))
assert.equal(new Set(smallObjects.map(([id])=>id)).size,60)

async function measure({stroke,polygons}){
  const {brush,createMask}=await import('/lib/compose/selection.js')
  const {outlineStroke}=await import('/lib/compose/outline-stroke.js')
  const {removeAlpha}=await import('/render/compose/remove-mask.js')
  const {removalBounds}=await import('/lib/compose/remove-limit.js')
  const [id,,x,y,u,v,radius]=stroke
  const {source,mask:target,clean,inside}=await window.streetInput({id,polygons})
  const {width:w,height:h}=source
  const box={left:Math.min(x,u),top:Math.min(y,v),right:Math.max(x,u),bottom:Math.max(y,v)}
  const photo=document.createElement('canvas')
  photo.width=w
  photo.height=h
  photo.getContext('2d').putImageData(clean,0,0)
  const selection=createMask(w,h,false,true)
  const ctx=selection.getContext('2d')
  brush(selection,{x:x/w,y:y/h},{x:u/w,y:v/h},{radius,hardness:1})
  const sample=()=>ctx.getImageData(0,0,w,h).data
  const base=sample(),start=performance.now()
  const local=outlineStroke(window.engine,photo,selection,box,radius)
  const elapsed=performance.now()-start,adjusted=sample()
  const passes=pixels=>{
    const mask={...source,pixels}
    const bounds=removalBounds(source,mask,3)
    const {top,left,w:width}=bounds
    const alpha=removeAlpha(mask,bounds,3)
    let area=0,hits=0,full=0,covered=0
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]>=32){
        area++
        if(target.pixels[i])hits++
      }
    }
    for(let i=0;i<alpha.length;i++){
      if(alpha[i]!==255)continue
      full++
      if(target.pixels[4*((top+Math.floor(i/width))*w+left+i%width)+3])covered++
    }
    return {area,full,precision:hits/area,recall:hits/inside.length,
      iou:hits/(area+inside.length-hits),withMargin:covered/inside.length}
  }
  for(let i=3;i<base.length;i+=4)if(adjusted[i]>base[i])throw Error('Selection leaked beyond brush')
  photo.width=selection.width=0
  return {id,changed:!!local?.changed,elapsed,original:passes(base),quick:passes(adjusted)}
}

function report(group,rows){
  const avg=fn=>+(rows.reduce((s,r)=>s+fn(r),0)/rows.length).toFixed(5)
  const times=rows.map(r=>r.elapsed).sort((a,b)=>a-b)
  const stats=mode=>Object.fromEntries(['precision','recall','iou','withMargin'].map(key=>[key,avg(r=>r[mode][key])]))
  console.log(browserName,group,JSON.stringify({n:rows.length,original:stats('original'),quick:stats('quick'),
    footprint:avg(r=>r.quick.full/r.original.full),wins:rows.filter(r=>r.quick.iou>r.original.iou).length,
    worse:rows.filter(r=>r.quick.iou<r.original.iou).length,
    time:[.5,.95].map(p=>+times[Math.ceil(p*times.length)-1].toFixed(2))}))
}

const browser=browserName==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(origin+'/credits/')
  await page.route(origin+'/street/*',route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({path:join(dir,id.padStart(12,'0')+'.jpg')})
  })
  await page.addScriptTag({content:'window.streetInput='+streetInput.toString()})
  await page.evaluate(async()=>{window.engine=await (await import('/engine/index.js')).createEngine()})
  const rows=[]
  for(const stroke of smallObjects){
    const [id,key]=stroke,a=byId.get(key)
    assert.ok(images.has(id)&&a.image_id===id&&!a.iscrowd)
    const row=await page.evaluate(measure,{stroke,polygons:a.segmentation})
    assert.ok(row.original.area>=row.quick.area&&row.quick.area>0&&row.quick.iou>0)
    rows.push(row)
  }
  report('dev',rows.slice(0,20))
  report('check',rows.slice(20))
  report('all',rows)
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,'objects-'+browserName+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
