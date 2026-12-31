// Paste one small COCO object over known background in each of the same
// 440 frames. Compare a hard Add stroke + Auto fill against Quick brush.
// Both pages see the same input, brush, nominal margin and sampling order.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {smallObjects} from './patch-object-samples.mjs'
import {samples} from './compose-street-sets.mjs'
import {streetInput} from './compose-street-input.mjs'

const {PORT,REFERENCE_PORT,REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT,PLAYWRIGHT}=process.env
const ports=[Number(REFERENCE_PORT),Number(PORT)],engine=process.argv[2]||'chrome'
assert.ok(dir&&ports.every(p=>p>0)&&ports[0]!==ports[1]&&['chrome','webkit'].includes(engine))
const {annotations}=JSON.parse(readFileSync(COCO_INSTANCES||join(dir,'../instances_val2017.json')))
const byId=new Map(annotations.map(a=>[a.id,a]))
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const worker=process.env.STREET_WORKER==='1'
const repeats=Number(process.env.STREET_RUNS||(worker?1:3))
assert.ok(repeats>=1&&Number.isInteger(repeats))

async function setup({quick,worker}){
  const {removalDraft}=await import('/lib/compose/removal.js')
  const {previewRemoval}=await import('/lib/compose/repair.js')
  const {brush,createMask}=await import('/lib/compose/selection.js')
  const {autoFill}=await import('/lib/compose/auto-fill.js')
  const {repair}=await import('/render/compose/heal-patch.js')
  const engine=quick&&await (await import('/engine/index.js')).createEngine()
  const fit=quick&&(await import('/lib/compose/outline-stroke.js')).outlineStroke
  window.measure=async save=>{
    const {source,photo,box,from,to,radius,score}=window.trial
    const {width,height}=source
    const stroke=createMask(width,height,false,true)
    brush(stroke,from,to,{radius,hardness:1})
    const start=performance.now()
    const local=quick&&fit(engine,photo,stroke,box,radius)
    const outline=performance.now()-start
    if(worker){
      const draft=removalDraft()
      const signal=new AbortController().signal
      try{
        draft.mark(stroke,null,null,local)
        const {doc,choice}=await previewRemoval(window.trial.doc,await draft.encode(),3,signal,'auto')
        const ms=performance.now()-start
        if(doc.layers.length!==2||!doc.layers[1].asset.size)throw Error('Missing packed repair')
        return {ms,outline,fill:choice.fill}
      }finally{draft.dispose()}
    }
    const mask=local||{width,height,pixels:stroke.getContext('2d').getImageData(0,0,width,height).data,max:255}
    const {fill}=autoFill(source,mask,3)
    const patch=await repair(source,mask,{margin:3,texture:fill==='texture',generate:fill==='generate'})
    const ms=performance.now()-start
    stroke.width=stroke.height=0
    return {ms,outline,fill,...(save?score(patch,save==='crop'):null)}
  }
}

async function prepare({id,stroke,polygons,center,worker}){
  const [other,,x,y,u,v,radius]=stroke
  const [{source,clean},object]=await Promise.all([
    window.streetInput({id,polygons:[]}),window.streetInput({id:other,polygons})
  ])
  const {width:w,height:h,pixels}=source
  const shift=(center,a,b,size)=>Math.round(Math.min(size-Math.max(a,b)-radius-12,
    Math.max(radius+12-Math.min(a,b),center-(a+b)/2)))
  const dx=shift(center[0],x,u,w),dy=shift(center[1],y,v,h)
  const box={left:Math.min(x,u)+dx,right:Math.max(x,u)+dx,top:Math.min(y,v)+dy,bottom:Math.max(y,v)+dy}
  const from={x:(x+dx)/w,y:(y+dy)/h},to={x:(u+dx)/w,y:(v+dy)/h}
  const inside=new Set()
  let initial=0
  for(const i of object.inside){
    const a=i/4%object.source.width+dx,b=Math.floor(i/4/object.source.width)+dy
    if(a<0||a>=w||b<0||b>=h)throw Error('Clipped object in '+id)
    const k=4*(b*w+a)
    inside.add(k)
    for(let c=0;c<3;c++){
      pixels[k+c]=object.source.pixels[i+c]
      initial+=Math.abs(pixels[k+c]-clean.data[k+c])
    }
  }
  window.trial?.photo.close()
  const dirty=new ImageData(pixels,w,h)
  const photo=await createImageBitmap(dirty)
  function score(patch,crop){
    // Include any uncovered foreground, even outside a trimmed repair.
    const frame=new ImageData(pixels.slice(),w,h)
    let outside=0,covered=0
    for(let j=0;j<patch.height;j++)for(let i=0;i<patch.width;i++){
      const k=4*((patch.y+j)*w+patch.x+i),q=4*(j*patch.width+i)
      const alpha=patch.pixels[q+3]/65535,object=inside.has(k)
      if(object&&alpha===1)covered++
      for(let c=0;c<3;c++){
        frame.data[k+c]=pixels[k+c]*(1-alpha)+patch.pixels[q+c]*alpha/257
        if(!object)outside+=Math.abs(frame.data[k+c]-clean.data[k+c])
      }
    }
    let rgb=0
    for(const k of inside)for(let c=0;c<3;c++)rgb+=Math.abs(frame.data[k+c]-clean.data[k+c])
    const n=inside.size
    const result={rgb:rgb/(3*n),outside:outside/(3*n),coverage:covered/n,total:(rgb+outside)/(3*n)}
    if(crop){
      const side=Math.min(w,h,128)
      const a=Math.min(w-side,Math.max(0,Math.round((box.left+box.right-side)/2)))
      const b=Math.min(h-side,Math.max(0,Math.round((box.top+box.bottom-side)/2)))
      const canvas=document.createElement('canvas')
      canvas.width=3*side
      canvas.height=side
      const ctx=canvas.getContext('2d')
      for(const [i,f] of [clean,dirty,frame].entries())ctx.putImageData(f,i*side-a,-b,a,b,side,side)
      result.crop=canvas.toDataURL().split(',')[1]
    }
    return result
  }
  window.trial={source,photo,box,from,to,radius,score}
  if(worker){
    const {createDocument,createLayer}=await import('/lib/compose/document.js')
    const canvas=document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    canvas.getContext('2d').putImageData(dirty,0,0)
    const asset=await new Promise(resolve=>canvas.toBlob(resolve))
    window.trial.doc=createDocument(createLayer('image',{width:w,height:h,asset}))
    canvas.width=canvas.height=0
  }
  return [initial,inside.size]
}

const quantile=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1]
function report(group,rows){
  const mean=fn=>+(rows.reduce((s,r)=>s+fn(r),0)/rows.length).toFixed(5)
  const modes=['add','quick'].map(key=>{
    const times=rows.map(r=>quantile(r[key].times,.5))
    return {key,ms:[.5,.95].map(p=>+quantile(times,p).toFixed(2)),mean:mean(r=>quantile(r[key].times,.5)),
      ...worker?{}:Object.fromEntries(['rgb','outside','total','coverage'].map(k=>[k,mean(r=>r[key][k])]))}
  })
  const compare=worker?{}:{wins:rows.filter(r=>r.add.total>r.quick.total).length,
    losses:rows.filter(r=>r.add.total<r.quick.total).length,switched:rows.filter(r=>r.add.fill!==r.quick.fill).length}
  console.log(engine,group,JSON.stringify({n:rows.length,modes,...compare}))
}

const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
try{
  const pages=[]
  for(const port of ports){
    const page=await browser.newPage(),url='http://127.0.0.1:'+port
    await page.goto(url+'/credits/')
    await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
    await page.addScriptTag({content:'window.streetInput='+streetInput.toString()})
    await page.route(url+'/street/*',route=>{
      const id=new URL(route.request().url()).pathname.split('/').at(-1)
      return route.fulfill({path:join(dir,id.padStart(12,'0')+'.jpg')})
    })
    await page.evaluate(setup,{quick:!!pages.length,worker})
    pages.push(page)
  }
  const rows=[]
  for(const [group,entries] of Object.entries(samples)){
    for(const [id,key,dx] of entries){
      const [x,y,w,h]=byId.get(key).bbox
      let i=(rows.length*17+3)%smallObjects.length
      if(smallObjects[i][0]===id)i=(i+1)%smallObjects.length
      const stroke=smallObjects[i],polygons=byId.get(stroke[1]).segmentation
      const params={id,center:[x+dx+w/2,y+h/2],stroke,polygons,worker}
      const [before,after]=await Promise.all(pages.map(p=>p.evaluate(prepare,params)))
      assert.deepEqual(before,after)
      const row={id,group,object:stroke[0],input:before,add:{times:[]},quick:{times:[]}}
      for(let t=rows.length?0:worker?-1:-6;t<repeats;t++){
        for(const k of (rows.length+t)%2?[1,0]:[0,1]){
          const mode=k?'quick':'add'
          const save=t===0&&(process.env.STREET_CROPS==='1'&&STREET_OUTPUT?'crop':true)
          const {ms,crop,...scores}=await pages[k].evaluate(flag=>window.measure(flag),save)
          if(t>=0)row[mode].times.push(ms)
          if(save)Object.assign(row[mode],scores)
          if(crop)writeFileSync(join(STREET_OUTPUT,id+'-'+mode+'.png'),Buffer.from(crop,'base64'))
        }
      }
      rows.push(row)
    }
    report(group,rows.filter(r=>r.group===group))
    if(process.argv[3]===group)break
  }
  if(!process.argv[3])assert.equal(new Set(rows.map(r=>r.id)).size,440)
  report('all',rows)
  if(STREET_OUTPUT)writeFileSync(join(STREET_OUTPUT,(worker?'preview-':'quick-')+engine+'.json'),JSON.stringify(rows))
}finally{await browser.close()}
