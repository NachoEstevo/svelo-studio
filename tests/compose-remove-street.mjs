// Optional COCO val2017 benchmark. Start the app on PORT, then run
// REPAIR_COCO=/path/to/val2017 node tests/compose-remove-street.mjs dev chrome
// Put instances_val2017.json alongside the JPEG folder, or set COCO_INSTANCES.
// Set STREET_OUTPUT to save rows and before/smooth/texture/generated crops.
// Set STREET_BASELINE=1 to skip generation. Exclude first call from warm timings.
// Run 'test' only after tuning. Photos and masks stay local.
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'

// Image ID, person annotation ID, horizontal shift for the paired occlusion.
// Visually screened streets, markets and transit. The shifted box excludes
// annotated people. It may still contain vehicles or other foreground detail.
const samples={
  dev:[
    [100624,500399,144],[119516,187761,51],[128372,185837,-79],[138979,215557,300],
    [171382,508516,-208],[206487,185568,-98],[226417,1273930,315],[233727,1732268,-37],
    [252219,481918,83],[278705,511685,114],[280710,238935,41],[303818,1304335,40],
    [314251,1712516,196],[392722,234292,-228],[393226,471260,72],[414510,2157191,148],
    [439593,208128,86],[521141,528376,102],[526728,494874,85],[577932,212268,-190],
  ],
  test:[
    [142472,229528,46],[147740,226111,365],[183709,568264,36],[301376,262356,-34],
    [309391,201901,-35],[18837,500347,-60],[227898,202891,-85],[478721,2156535,79],
    [401862,1262391,-328],[469246,186326,68],[531036,191770,-86],[538364,199266,51],
    [574702,1216228,-192],[9769,466555,56],[11197,252476,65],[17627,196731,-31],
    [21839,448149,78],[26204,194628,52],[31118,474470,-26],[61268,205534,37],
    [69356,514328,-219],[74058,560055,344],[82812,1717467,-400],[110784,1728951,61],
    [122166,195981,136],[133819,252557,33],[169169,226010,-208],[172648,453741,86],
    [177861,1235525,-86],[193717,459303,-114],[209222,1266398,-58],[226802,220783,35],
    [277005,1249939,232],[284445,1701926,-312],[287874,201843,39],[292236,218942,190],
    [293794,475710,-39],[303863,202040,-43],[306136,223197,-46],[313182,2166572,45],
    [319607,195569,60],[334371,216748,40],[338624,209074,88],[361103,1301063,69],
    [373353,444589,-108],[376625,1246487,-245],[381971,186842,66],[395801,1237677,64],
    [396338,1711911,75],[408120,1713625,45],[413689,230134,62],[431876,204092,-232],
    [441553,1744441,-189],[458325,494456,-172],[492937,198827,109],[545219,1733155,-144],
    [558213,227386,71],[563604,197769,68],[563702,1229604,34],[568439,1201758,-85],
  ],
}
const [,,split='dev',engine='chrome']=process.argv
const {REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT:out,PLAYWRIGHT,PORT}=process.env
assert.ok(dir,'Set REPAIR_COCO to the local COCO val2017 JPEG folder')
assert.ok(['dev','test'].includes(split)&&['chrome','webkit'].includes(engine))
assert.equal(new Set([...samples.dev,...samples.test].map(r=>r[0])).size,80)
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(PORT||4173)
const annotations=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json'))).annotations
const modes=['smooth','texture']
if(!process.env.STREET_BASELINE)modes.push('generate')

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
    if(!shift){
      if(save){
        if(!preview.width)append(clean,patch,0)
        append(frame,patch,modes.indexOf(mode)+1)
      }
      return {ms}
    }
    // Mean absolute contrast gap per hole, and local gradient error to
    // distinguish correct edge placement from a similarly busy texture.
    const luma=(data,i)=>(data[i]+2*data[i+1]+data[i+2])/4
    function gradient(step){
      let reference=0,actual=0,error=0,n=0
      for(const i of inside)for(const j of [i+4*step,i+4*step*width]){
        if(!alpha[j+3])continue
        const a=luma(clean.data,i)-luma(clean.data,j)
        const b=luma(frame.data,i)-luma(frame.data,j)
        reference+=Math.abs(a)
        actual+=Math.abs(b)
        error+=Math.abs(a-b)
        n++
      }
      return {gap:Math.abs(reference-actual)/n,error:error/n}
    }
    // Normalize both errors by occluded area. Their sum charges collateral
    // changes in the margin and feather without rewarding a larger patch.
    return {ms,rgb:rgb/(3*covered),outside:outside/(3*covered),g1:gradient(1),g4:gradient(4)}
  }
  const scores={}
  // Rotate execution order while keeping preview columns fixed.
  for(let i=0;i<modes.length;i++){
    const mode=modes[(offset+i)%modes.length]
    scores[mode]=await score(mode)
  }
  return {area:inside.length,scores,crop:save&&!shift?preview.toDataURL().split(',')[1]:null}
}

function summarize(rows){
  const metrics={}
  for(const mode of modes){
    const timings=rows.slice(1).map(r=>r.person[mode].ms).sort((a,b)=>a-b)
    const quantile=p=>timings[Math.ceil(p*timings.length)-1]
    const mean=f=>rows.reduce((sum,r)=>sum+f(r.paired[mode]),0)/rows.length
    const values={firstMs:rows[0].person[mode].ms,ms50:quantile(.5),ms95:quantile(.95),msMax:timings.at(-1),
      rgb:mean(s=>s.rgb),outside:mean(s=>s.outside),
      gap1:mean(s=>s.g1.gap),gap4:mean(s=>s.g4.gap),
      error1:mean(s=>s.g1.error),error4:mean(s=>s.g4.error)}
    for(const k in values){
      assert.ok(Number.isFinite(values[k]))
      values[k]=+values[k].toFixed(3)
    }
    metrics[mode]=values
  }
  return metrics
}

if(out)mkdirSync(out,{recursive:true})
const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const page=await browser.newPage()
  await page.goto(origin+'/credits/')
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
    const paired=await page.evaluate(measure,{...params,shift:dx})
    rows.push({id,area,person:scores,paired:paired.scores})
    if(out)writeFileSync(join(out,id+'.png'),Buffer.from(crop,'base64'))
  }
  if(modes.includes('generate')){
    for(const base of ['smooth','texture']){
      assert.ok(rows.some(({paired})=>paired[base].rgb!==paired.generate.rgb),
        'Generation matched '+base+' for every occlusion. Check the repair mode.')
    }
  }
  if(out)writeFileSync(join(out,split+'-'+engine+'.json'),JSON.stringify(rows))
  console.log(JSON.stringify({engine,version:browser.version(),split,n:rows.length,...summarize(rows)}))
}finally{await browser.close()}
