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
    // The two-pixel scoring tolerance overlaps on this pair. Also measure
    // the actual spacing and the remaining contrast against the outer sky.
    let pair
    if(id===534827){
      const {createRenderer}=await import('/render/index.js')
      const display=document.createElement('canvas')
      const renderer=await createRenderer(display)
      renderer.setSource(canvas)
      const {width:w,height:h}=canvas
      const output=document.createElement('canvas')
      output.width=w
      output.height=h
      const view=output.getContext('2d',{willReadFrequently:true})
      function at(path,x){
        const i=path.findIndex(([u])=>u>=x)
        const [a,b]=path[i-1],[c,d]=path[i]
        return b+(x-a)*(d-b)/(c-a)
      }
      function contrast(heals){
        renderer.draw({heals})
        view.drawImage(display,0,0)
        const data=view.getImageData(0,0,w,h).data
        let total=0,count=0
        for(let x=55;x<473;x++){
          const y=Math.round((at(spans[0].points,x)+at(spans[1].points,x))/2-.5)
          const sample=d=>{
            const k=4*((y+d)*w+x)
            return (data[k]+2*data[k+1]+data[k+2])/4
          }
          const top=(sample(-7)+sample(-6)+sample(-5))/3
          const bottom=(sample(5)+sample(6)+sample(7))/3
          for(let i=-4;i<=4;i++){
            total+=Math.abs(sample(i)-top-(i+6)*(bottom-top)/12)
            count++
          }
        }
        return total/count
      }
      const marks=window.guidedWires(canvas,spans,id,0)
      const gaps=[]
      for(let x=55;x<473;x++)gaps.push(h*Math.abs(at(marks[1].path,x/w)-at(marks[0].path,x/w)))
      pair={medianGap:gaps.sort((a,b)=>a-b)[gaps.length>>1],before:contrast([]),after:contrast(marks)}
      renderer.dispose?.()
    }
    const probes=[0,2.5,-2.5].map(shift=>{
      const marks=window.guidedWires(canvas,spans,id,shift)
      return {shift,coverage:window.scoreCables(ctx,spans,marks,2)}
    })
    return {id,kind,probes,pair}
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
    if(row.pair)console.log(engine,'close pair',row.id,row.pair)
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
