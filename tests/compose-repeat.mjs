// Set REPAIR_COCO for original photographs. Use the same test script
// against the reference server and the candidate. Set STREET_OUTPUT for data.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {samples} from './compose-street-sets.mjs'
import {regions} from './compose-repeat-regions.mjs'
import {obstruct,patternFrame} from './compose-repeat-cases.mjs'

const {PORT,STREET_OUTPUT,REPAIR_COCO:dir,PLAYWRIGHT}=process.env
const engine=process.argv[2]||'chrome'
const dev=process.argv[3]==='dev'
const ids=new Set(Object.values(samples).flat().map(r=>r[0]))
assert.equal(new Set(regions.map(a=>a[0])).size,40)
assert.ok(regions.every(([id],i)=>ids.has(id)&&samples.dev.some(r=>r[0]===id)===(i<7)))
assert.ok(dir&&['chrome','webkit'].includes(engine))
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const url='http://127.0.0.1:'+Number(PORT||4173)

async function examine({id,pose,bits,x,y,kind,stroke,save}){
  const {repair}=await import('/render/compose/heal-patch.js')
  const {autoFill}=await import('/lib/compose/auto-fill.js')
  let clean
  if(id){
    const image=await createImageBitmap(await fetch('/street/'+id).then(r=>r.blob()))
    const canvas=document.createElement('canvas')
    const width=canvas.width=image.width,height=canvas.height=image.height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(image,0,0)
    image.close()
    clean={width,height,max:255,pixels:ctx.getImageData(0,0,width,height).data}
    canvas.width=canvas.height=0
  }else clean=window.patternFrame(kind,pose,bits)
  const {source,mask,inside}=window.obstruct(clean,x,y,stroke)
  const {width:w,max}=clean,unit=max/255
  const choice=autoFill(source,mask,3).fill
  const start=performance.now()
  const patch=await repair(source,mask,{margin:3,generate:true})
  const ms=performance.now()-start
  const output=source.pixels.slice()
  let rgb=0,outside=0,gradient=0,n=0,covered=0
  for(let v=0;v<patch.height;v++)for(let u=0;u<patch.width;u++){
    const p=4*((patch.y+v)*w+patch.x+u),q=4*(v*patch.width+u)
    const a=patch.pixels[q+3]/65535
    if(a===1&&mask.pixels[p+3])covered++
    for(let c=0;c<3;c++){
      output[p+c]=Math.round(output[p+c]*(1-a)+patch.pixels[q+c]*a*max/65535)
      const err=Math.abs(output[p+c]-clean.pixels[p+c])/unit
      if(mask.pixels[p+3])rgb+=err
      else outside+=err
    }
  }
  if(covered!==inside.length)throw Error('Missing coverage')
  // Measure signed gradient disagreement in both axes, including where a
  // line was erased, rotated, shifted or invented inside the object.
  const luma=(a,k)=>(a[k]+2*a[k+1]+a[k+2])/(4*unit)
  for(const k of inside)for(const j of [k+4,k+4*w]){
    if(!mask.pixels[j+3])continue
    gradient+=Math.abs((luma(clean.pixels,j)-luma(clean.pixels,k))-(luma(output,j)-luma(output,k)))
    n++
  }
  const result={rgb:rgb/(3*covered),outside:outside/(3*covered),gradient:gradient/n,choice,ms}
  if(save){
    const canvas=document.createElement('canvas')
    canvas.width=3*80
    canvas.height=80
    const ctx=canvas.getContext('2d'),frame=ctx.createImageData(80,80)
    for(const [i,data] of [clean.pixels,source.pixels,output].entries()){
      for(let v=0;v<80;v++)for(let u=0;u<80;u++){
        const py=Math.min(clean.height-1,Math.max(0,y+v-40)),px=Math.min(w-1,Math.max(0,x+u-40))
        const pos=4*(py*w+px)
        for(let c=0;c<4;c++)frame.data[4*(v*80+u)+c]=data[pos+c]/unit
      }
      ctx.putImageData(frame,i*80,0)
    }
    result.crop=canvas.toDataURL().split(',')[1]
  }
  return result
}

const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(url+'/credits/')
  await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
  for(const fn of [patternFrame,obstruct])await page.addScriptTag({content:'window.'+fn.name+'='+fn.toString()})
  await page.route(url+'/street/*',route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({path:join(dir,id.padStart(12,'0')+'.jpg')})
  })
  const scenes=[]
  for(const kind of ['brick','windows','sign','roof','shutter'])for(let pose=0;pose<4;pose++)
    for(const bits of [8,16])scenes.push({kind,pose,bits,x:96,y:96})
  for(const [id,x,y,kind] of regions.slice(0,dev?7:40))scenes.push({kind,id,x,y,bits:8})
  const rows=[]
  for(const scene of scenes)for(const stroke of [false,true]){
    const {crop,...scores}=await page.evaluate(examine,{...scene,stroke,save:!!STREET_OUTPUT})
    const key=[scene.id||scene.kind,scene.pose??'real',scene.bits,+stroke].join('-')
    if(crop)writeFileSync(join(STREET_OUTPUT,key+'.png'),Buffer.from(crop,'base64'))
    rows.push({key,...scene,stroke,...scores})
  }
  for(const group of ['brick','windows','sign','roof','shutter','all','real']){
    const set=rows.filter(r=>group==='real'?r.id:!r.id&&(group==='all'||r.kind===group))
    const mean=k=>+(set.reduce((s,r)=>s+r[k],0)/set.length).toFixed(3)
    console.log(engine,group,set.length,JSON.stringify({rgb:mean('rgb'),outside:mean('outside'),gradient:mean('gradient'),
      auto:set.filter(r=>r.choice==='generate').length}))
  }
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,'repeat-'+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
