// Run against a server on PORT. Use identical line samples for both versions.
// REPAIR_COCO points at COCO val2017 JPEGs, STREET_OUTPUT saves JSON results.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {samples as collection} from './compose-street-sets.mjs'
import {scoreCables} from './wire-cases.mjs'
import {samples as original,extra} from './patch-wire-paths.mjs'
import {prepareGestures} from './wire-gestures.mjs'

const {PORT,PLAYWRIGHT,REPAIR_COCO,STREET_OUTPUT}=process.env
const engine=process.argv[2]||'chrome'
const supplementary=process.argv[3]==='extra'
const guided=process.env.WIRE_PRESET==='1'
const real=supplementary?extra:original
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
assert.ok(REPAIR_COCO&&['chrome','webkit'].includes(engine))
const origin='http://127.0.0.1:'+Number(PORT||4173)
const photos=new Set(Object.values(collection).flat().map(r=>r[0]))
assert.ok(real.every(([id])=>photos.has(id)!==supplementary))
assert.equal(new Set(real.map(([id])=>id)).size,supplementary?10:15)
assert.equal(real.reduce((count,[,,wires])=>count+wires.length,0),supplementary?26:40)

function samples(path){
  const points=[]
  for(let i=2;i<path.length;i+=2){
    const x=path[i-2],y=path[i-1],dx=path[i]-x,dy=path[i+1]-y
    const n=Math.ceil(Math.hypot(dx,dy))
    for(let j=0;j<n;j++)points.push([x+dx*j/n,y+dy*j/n])
  }
  points.push(path.slice(-2))
  return {points}
}

async function measure({id,spans,kind}){
  const {findWires}=await import('/lib/find-wires.js')
  const bitmap=await createImageBitmap(await fetch('/street/'+id).then(r=>r.blob()))
  const canvas=document.createElement('canvas')
  canvas.width=bitmap.width
  canvas.height=bitmap.height
  const ctx=canvas.getContext('2d')
  ctx.drawImage(bitmap,0,0)
  bitmap.close()
  if(window.guidedWires){
    const probes=[0,2.5,-2.5].map(shift=>{
      const marks=window.guidedWires(canvas,spans,id,shift)
      return {shift,coverage:window.scoreCables(ctx,spans,marks,2)}
    })
    return {id,kind,probes}
  }
  const marks=await findWires(canvas)
  const coverage=window.scoreCables(ctx,spans,marks,2)
  return {id,kind,coverage,marks:marks.length}
}

const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(origin+'/credits/')
  if(guided)await page.evaluate(prepareGestures)
  await page.addScriptTag({content:'window.scoreCables='+scoreCables.toString()})
  await page.route(origin+'/street/*',route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({path:join(REPAIR_COCO,id.padStart(12,'0')+'.jpg')})
  })
  const rows=[]
  for(const [id,kind,paths] of real){
    const row=await page.evaluate(measure,{id,kind,spans:paths.map(samples)})
    for(const probe of row.probes??[row])assert.equal(probe.coverage.length,paths.length)
    rows.push(row)
    if(!guided)console.log(id,kind,row.marks,row.coverage.map(x=>+x.toFixed(2)))
  }
  for(const [index,{shift}] of (rows[0].probes??[{}]).entries()){
    const coverage=rows.flatMap(r=>r.probes?.[index].coverage??r.coverage)
    console.log(engine,'all',JSON.stringify({photos:rows.length,spans:coverage.length,shift,
      hits:coverage.filter(r=>r>=.75).length,mean:coverage.reduce((s,v)=>s+v)/coverage.length}))
  }
  const prefix=(guided?'guided-':'')+(supplementary?'extra-':'native-')
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,prefix+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
