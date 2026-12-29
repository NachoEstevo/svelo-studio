// Optional COCO val2017 benchmark. Start the app on PORT, then run
// REPAIR_COCO=/path/to/val2017 node tests/compose-remove-street.mjs dev chrome
// Put instances_val2017.json alongside the JPEG folder, or set COCO_INSTANCES.
// STREET_OUTPUT saves rows and before/smooth/texture/generated crops.
// STREET_PAIRED=1 also saves the corresponding known-background crops.
// Set STREET_BASELINE=1 to skip generation. Exclude first call from warm timings.
// STREET_NEUTRAL=1 zeros scene logits only. Use a separate STREET_OUTPUT
// directory for these neutral-* controls. Their timings include interception.
// STREET_NO_PLANES=1 checks the contribution from the perspective pass.
// It skips ray projection only, preserving the native boundary refinement.
// Run 'test' only after tuning. Photos and masks stay local.
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {lineScorer} from './compose-geometry-score.mjs'
import {samples} from './compose-street-samples.mjs'

const [,,split='dev',engine='chrome']=process.argv
// 'extra' is a separate held-out pool. Keep the historical splits unchanged.
if(split==='extra'){
  const {extra}=await import('./compose-extra-samples.mjs')
  assert.equal(extra.length,220)
  assert.equal(new Set([...samples.dev,...samples.test,...extra].map(r=>r[0])).size,300)
  samples.extra=extra
}
const {REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT:out,PLAYWRIGHT,PORT}=process.env
assert.ok(dir,'Set REPAIR_COCO to the local COCO val2017 JPEG folder')
assert.ok(['dev','test','extra'].includes(split)&&['chrome','webkit'].includes(engine))
assert.equal(new Set([...samples.dev,...samples.test].map(r=>r[0])).size,80)
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(PORT||4173)
const annotations=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json'))).annotations
const modes=['smooth','texture']
if(!process.env.STREET_BASELINE)modes.push('generate')
const neutral=process.env.STREET_NEUTRAL==='1'
const planarOff=process.env.STREET_NO_PLANES==='1'
const prefix=neutral?'neutral-':planarOff?'no-planes-':''
if(planarOff)assert.ok(!neutral&&modes.includes('generate'))
if(neutral)assert.ok(modes.includes('generate'),'STREET_NEUTRAL requires Generate.')

async function measure({id,polygons,shift,modes,save,offset}){
  const {repair}=await import('/render/compose/heal-patch.js')
  const image=await createImageBitmap(await (await fetch('/street/'+id)).blob())
  const {width,height}=image
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0)
  image.close()
  const clean=ctx.getImageData(0,0,width,height)
  const pixels=clean.data.slice(),source={width,height,max:255,pixels}
  ctx.clearRect(0,0,width,height)
  for(const polygon of polygons){
    ctx.beginPath()
    for(let i=0;i<polygon.length;i+=2)ctx.lineTo(polygon[i]+shift,polygon[i+1])
    ctx.fill()
  }
  const alpha=ctx.getImageData(0,0,width,height).data
  const mask={...source,pixels:alpha}
  const inside=[]
  for(let i=0;i<alpha.length;i+=4){
    alpha[i+3]=alpha[i+3]>=128?255:0
    if(!alpha[i+3])continue
    inside.push(i)
    if(shift){
      pixels[i]=pixels[i+2]=255
      pixels[i+1]=0
    }
  }
  const line=shift&&window.lineScorer(clean,alpha,inside)
  const preview=document.createElement('canvas')
  preview.width=0
  function append(frame,patch,index){
    const side=Math.min(width,height,Math.max(180,Math.ceil(1.5*patch.height)))
    const x=Math.max(0,Math.min(width-side,Math.round(patch.x+(patch.width-side)/2)))
    const y=Math.max(0,Math.min(height-side,Math.round(patch.y+(patch.height-side)/2)))
    if(!preview.width){
      preview.width=side*(1+modes.length)
      preview.height=side
    }
    preview.getContext('2d').putImageData(frame,index*side-x,-y,x,y,side,side)
  }
  async function score(mode){
    const start=performance.now()
    const patch=await repair(source,mask,{margin:3,texture:mode==='texture',generate:mode==='generate'})
    const ms=performance.now()-start
    const frame=new ImageData(pixels.slice(),width,height)
    let rgb=0,outside=0,covered=0
    for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
      const i=4*((patch.y+y)*width+patch.x+x),q=4*(y*patch.width+x)
      const a=patch.pixels[q+3]/65535
      if(alpha[i+3]&&a===1)covered++
      for(let c=0;c<3;c++){
        const value=a*patch.pixels[q+c]/257+(1-a)*pixels[i+c]
        frame.data[i+c]=value
        const error=Math.abs(value-clean.data[i+c])
        if(alpha[i+3])rgb+=error
        else outside+=error
      }
    }
    if(!inside.length||covered!==inside.length)throw Error('Incomplete coverage on '+id)
    if(save){
      if(!preview.width)append(clean,patch,0)
      append(frame,patch,modes.indexOf(mode)+1)
    }
    if(!shift)return {ms}
    // Mean absolute contrast gap per hole, and local gradient error to
    // distinguish correct edge placement from a similarly busy texture.
    const luma=(data,i)=>(data[i]+2*data[i+1]+data[i+2])/4
    function gradient(step){
      let reference=0,actual=0,error=0,n=0
      // A whole-hole average can hide smoothing on a wall when a second
      // part becomes too noisy. Compare the strength in each 16 px cell.
      const columns=Math.ceil(width/16)
      const cells=new Float64Array(columns*Math.ceil(height/16))
      for(const i of inside)for(const j of [i+4*step,i+4*step*width]){
        if(!alpha[j+3])continue
        const a=luma(clean.data,i)-luma(clean.data,j)
        const b=luma(frame.data,i)-luma(frame.data,j)
        reference+=Math.abs(a)
        actual+=Math.abs(b)
        const p=i>>2
        cells[Math.floor(p/(16*width))*columns+((p%width)>>4)]+=Math.abs(a)-Math.abs(b)
        error+=Math.abs(a-b)
        n++
      }
      const local=cells.reduce((sum,d)=>sum+Math.abs(d),0)/n
      return {local,reference:reference/n,gap:Math.abs(reference-actual)/n,error:error/n}
    }
    // Normalize both errors by occluded area. Their sum charges collateral
    // changes in the margin and feather without rewarding a larger patch.
    return {ms,rgb:rgb/(3*covered),outside:outside/(3*covered),g1:gradient(1),g4:gradient(4),line:line(frame.data)}
  }
  const scores={}
  // Rotate execution order while keeping preview columns fixed.
  for(let i=0;i<modes.length;i++){
    const mode=modes[(offset+i)%modes.length]
    scores[mode]=await score(mode)
  }
  return {area:inside.length,scores,crop:save?preview.toDataURL().split(',')[1]:null}
}

function summarize(rows){
  const metrics={}
  for(const mode of modes){
    const timings=rows.slice(1).map(r=>r.person[mode].ms).sort((a,b)=>a-b)
    const quantile=p=>timings[Math.ceil(p*timings.length)-1]
    const mean=f=>rows.reduce((sum,r)=>sum+f(r.paired[mode]),0)/rows.length
    const values={firstMs:rows[0].person[mode].ms,ms50:quantile(.5),ms95:quantile(.95),msMax:timings.at(-1),
      rgb:mean(s=>s.rgb),outside:mean(s=>s.outside),
      local1:mean(s=>s.g1.local),local4:mean(s=>s.g4.local),
      gap1:mean(s=>s.g1.gap),gap4:mean(s=>s.g4.gap),
      error1:mean(s=>s.g1.error),error4:mean(s=>s.g4.error)}
    for(const k in values){
      assert.ok(Number.isFinite(values[k]))
      values[k]=+values[k].toFixed(3)
    }
    // Equal weight per photo with reference geometry. A flat hole has
    // no line error measurement, not a perfect reconstruction.
    const lines=rows.map(r=>r.paired[mode].line).filter(l=>l.n)
    values.linePhotos=lines.length
    values.lineError=lines.length?+(lines.reduce((sum,l)=>sum+l.error,0)/lines.length).toFixed(3):null
    metrics[mode]=values
  }
  return metrics
}

if(out)mkdirSync(out,{recursive:true})
const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const page=await browser.newPage()
  let overridden=false
  if(planarOff)await page.route(origin+'/engine/reconstruct.js',async route=>{
    const response=await route.fetch()
    const source=await response.text()
    const body=source.replace('for(const transpose of [false,true])','for(const transpose of [])')
    if(body===source)return route.abort()
    overridden=true
    await route.fulfill({response,body})
  })
  if(neutral)await page.route(origin+'/lib/compose/scene.js',async route=>{
    const response=await route.fetch()
    const source=await response.text()
    // Keep the trained RGB output, search budget, blending, and native
    // anchor intact. Replace only the input to the scene softmax.
    const body=source.replace(/export function sceneMap\(logits,[^\n]+\)\{/,
      '$&\n  logits=new Float32Array(logits.length)')
    if(body===source)return route.abort()
    overridden=true
    await route.fulfill({response,body})
  })
  await page.goto(origin+'/credits/')
  await page.addScriptTag({content:'window.lineScorer='+lineScorer.toString()})
  if(modes.includes('generate'))await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
  await page.route(origin+'/street/*',route=>{
    const id=Number(new URL(route.request().url()).pathname.split('/').at(-1))
    return route.fulfill({path:join(dir,String(id).padStart(12,'0')+'.jpg')})
  })
  const rows=[]
  for(const [id,annotation,dx] of samples[split]){
    const person=annotations.find(a=>a.id===annotation)
    assert.ok(person?.image_id===id&&person.category_id===1&&!person.iscrowd)
    const params={id,polygons:person.segmentation,modes,save:!!out,offset:rows.length}
    const {area,scores,crop}=await page.evaluate(measure,{...params,shift:0})
    if(neutral||planarOff)assert.ok(overridden,'Control override was not applied.')
    const paired=await page.evaluate(measure,{...params,shift:dx,save:!!out&&process.env.STREET_PAIRED==='1'})
    rows.push({id,area,person:scores,paired:paired.scores})
    if(out)writeFileSync(join(out,prefix+id+'.png'),Buffer.from(crop,'base64'))
    if(paired.crop)writeFileSync(join(out,prefix+id+'-paired.png'),Buffer.from(paired.crop,'base64'))
  }
  if(modes.includes('generate')){
    for(const base of ['smooth','texture']){
      assert.ok(rows.some(({paired})=>paired[base].rgb!==paired.generate.rgb),
        'Generation matched '+base+' for every occlusion. Check the repair mode.')
    }
  }
  if(out)writeFileSync(join(out,prefix+split+'-'+engine+'.json'),JSON.stringify(rows))
  console.log(JSON.stringify({engine,version:browser.version(),split,neutral:neutral||undefined,planarOff:planarOff||undefined,n:rows.length,...summarize(rows)}))
}finally{await browser.close()}
