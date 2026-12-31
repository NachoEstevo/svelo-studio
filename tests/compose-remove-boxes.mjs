// Run with the app on PORT and REPAIR_COCO pointing at val2017 JPEGs.
// Set STREET_OUTPUT to a fresh directory. COCO_INSTANCES defaults to
// ../instances_val2017.json.
// Optional arguments: all|dev|test|extra|blind|confirm, chrome|webkit. Fresh context per photo.
// STREET_FAST=1 skips screenshots and extra settling frames. For quality runs,
// STREET_SHARD=1/3 through 3/3 write separate shard-1-of-3 etc. directories.
// Run serially for timings. Combine rows, not summary averages, across shards.
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {samples} from './compose-street-sets.mjs'

const [,,split='all',engine='chrome']=process.argv
const {REPAIR_COCO:dir,COCO_INSTANCES,STREET_OUTPUT:root,PLAYWRIGHT,PORT,STREET_SHARD:shard}=process.env
assert.ok(dir&&root,'Set REPAIR_COCO and STREET_OUTPUT')
assert.ok((split==='all'||Object.hasOwn(samples,split))&&['chrome','webkit'].includes(engine))
const fast=process.env.STREET_FAST==='1'
const groups=split==='all'?['dev','test']:[split]
const count=groups.reduce((n,group)=>n+samples[group].length,0)
const [part,total]=(shard??'1/1').split('/').map(Number)
assert.ok((shard===undefined||/^[1-9]\d*\/[1-9]\d*$/.test(shard))&&part<=total&&total<=count,
  'Set STREET_SHARD to i/n with 1 <= i <= n <= '+count)
const out=shard?join(root,`shard-${part}-of-${total}`):root
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(PORT||4173)
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const {images,annotations}=read(COCO_INSTANCES||join(dir,'../instances_val2017.json'))
assert.equal(new Set([...samples.dev,...samples.test].map(r=>r[0])).size,80)
const people=annotations.filter(a=>a.category_id===1)
mkdirSync(out,{recursive:true})

// Define overlap before detection: unique other person pixels inside the
// target box >= 1% of visible target area. Ignore crowd RLE, log its presence.
// Exclude ambiguous pixels shared by annotations from the other-person union.
function reference({width,height,bbox:[x,y,w,h],target,others}){
  function raster(polygons){
    const c=document.createElement('canvas')
    c.width=width
    c.height=height
    const ctx=c.getContext('2d')
    for(const poly of polygons){
      ctx.beginPath()
      for(let i=0;i<poly.length;i+=2)ctx.lineTo(poly[i],poly[i+1])
      ctx.fill()
    }
    return ctx.getImageData(0,0,width,height).data
  }
  const a=raster(target),b=raster(others)
  const labels=new Uint8Array(width*height)
  let area=0,neighbors=0,inBox=0
  for(let i=0;i<labels.length;i++){
    if(a[4*i+3]>=128){
      labels[i]=1
      area++
    }else if(b[4*i+3]>=128){
      labels[i]=2
      neighbors++
      const u=i%width+.5,v=Math.floor(i/width)+.5
      if(u>=x&&u<x+w&&v>=y&&v<y+h)inBox++
    }
  }
  if(!area)throw Error('Missing target')
  // Evaluate both selection and actual image changes at source resolution.
  window.score=(c,changed)=>{
    const ctx=c.getContext('2d')
    const pixels=ctx.getImageData(0,0,c.width,c.height).data
    const prev=window.original
    let hit=0,selected=0,spill=0
    for(let i=0;i<labels.length;i++){
      const u=Math.floor((i%width+.5)*c.width/width)
      const v=Math.floor((Math.floor(i/width)+.5)*c.height/height)
      const j=4*(u+v*c.width)
      const marked=changed?Math.max(Math.abs(prev[j]-pixels[j]),Math.abs(prev[j+1]-pixels[j+1]),
        Math.abs(prev[j+2]-pixels[j+2]))>3:pixels[j+3]>=128
      if(!marked)continue
      selected++
      if(labels[i]===1)hit++
      if(labels[i]===2)spill++
    }
    return {selected,hit,spill,iou:hit/(area+selected-hit),coverage:hit/area,
      spillPerTarget:spill/area,spillShare:selected?spill/selected:0}
  }
  return {area,neighbors,inBox,overlap:inBox*100>=area}
}

async function run(browser,group,[id,annotation]){
  const page=await browser.newPage({viewport:{width:1440,height:960}})
  page.setDefaultTimeout(10000)
  const {width,height,file_name}=images.find(im=>im.id===id)
  const persons=people.filter(a=>a.image_id===id)
  const {bbox,segmentation:target}=persons.find(a=>a.id===annotation&&!a.iscrowd)
  const others=persons.filter(a=>a.id!==annotation&&!a.iscrowd).flatMap(a=>a.segmentation)
  const row={id,annotation,group,bbox,crowd:persons.some(a=>a.iscrowd),stage:'open'}
  const canvas=page.locator('#cp-canvas')
  const btn=name=>page.locator('#compose [data-cmd="'+name+'"]').first()
  const shot=name=>canvas.screenshot({path:join(out,id+'-'+name+'.jpg'),quality:92})
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    if(!fast)await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  }
  const cmd=async name=>{
    row.stage=name
    await btn(name).click()
    await ready()
  }
  const start=event=>page.evaluate(type=>{
    document.addEventListener(type,()=>{
      const t=performance.now()
      function check(){
        if(document.querySelector('#cp-busy')?.hidden){
          requestAnimationFrame(()=>window.elapsed=performance.now()-t)
        }else requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    },{capture:true,once:true})
    window.elapsed=0
  },event)
  const elapsed=async()=>{
    await page.waitForFunction(()=>window.elapsed>0)
    return page.evaluate(()=>+window.elapsed.toFixed(1))
  }
  try{
    await page.goto(origin)
    Object.assign(row,await page.evaluate(reference,{width,height,bbox,target,others}))
    await page.waitForSelector('#open-photos')
    await page.setInputFiles('#files',join(dir,file_name))
    await page.waitForSelector('#hist')
    await page.click('#compose-open')
    await canvas.waitFor()
    await ready()
    await cmd('retouch')
    await cmd('patch-remove')
    await canvas.evaluate(c=>{window.original=c.getContext('2d').getImageData(0,0,c.width,c.height).data})
    if(!fast)await shot('before')
    const b=await canvas.boundingBox(),[x,y,w,h]=bbox
    row.stage='detect'
    await page.mouse.move(b.x+b.width*x/width,b.y+b.height*y/height)
    await page.mouse.down()
    await page.mouse.move(b.x+b.width*(x+w)/width,b.y+b.height*(y+h)/height,{steps:8})
    await start('pointerup')
    await page.mouse.up()
    await ready()
    row.detectMs=await elapsed()
    if(!await btn('remove-preview').count())throw Error('No detection')
    row.mask=await page.locator('#cp-tint canvas').evaluate(c=>window.score(c,false))
    if(!fast)await shot('mask')
    await cmd('remove-preview')
    if(!await btn('remove-generate').isVisible())throw Error('No removal preview')
    await start('click')
    await cmd('remove-generate')
    row.generateMs=await elapsed()
    assert.equal(await btn('remove-generate').getAttribute('aria-pressed'),'true')
    row.changed=await canvas.evaluate(c=>window.score(c,true))
    if(!fast)await shot('result')
    assert.ok(row.changed.selected,'Generated image unchanged')
    row.stage='done'
  }catch(e){
    row.error=e.message.slice(0,250)
    row.toast=await page.evaluate(()=>document.querySelector('#toast')?.textContent).catch(()=>null)
    if(!fast)await page.screenshot({path:join(out,id+'-error.png')}).catch(()=>{})
  }finally{await page.close()}
  return row
}

function summarize(rows){
  // A missing output changes no pixels. Keep that zero in both coverage
  // and spill, and report completion counts alongside every average.
  const mean=(field,key)=>rows.reduce((n,r)=>n+(r[field]?.[key]??0),0)/rows.length
  const times=key=>{
    const ms=rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b)
    return {n:ms.length,p50:ms[Math.ceil(.5*ms.length)-1],p95:ms[Math.ceil(.95*ms.length)-1]}
  }
  return {n:rows.length,masks:rows.filter(r=>r.mask).length,done:rows.filter(r=>r.stage==='done').length,
    iou:mean('mask','iou'),coverage:mean('mask','coverage'),spillPerTarget:mean('mask','spillPerTarget'),
    changedCoverage:mean('changed','coverage'),changedSpillPerTarget:mean('changed','spillPerTarget'),
    detectMs:times('detectMs'),generateMs:times('generateMs')}
}

const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
try{
  const rows=[]
  let index=0
  for(const group of groups){
    for(const sample of samples[group]){
      if(index++%total!==part-1)continue
      const row=await run(browser,group,sample)
      rows.push(row)
      writeFileSync(join(out,'rows.json'),JSON.stringify(rows,null,2))
      console.log(JSON.stringify(row))
    }
  }
  const report={engine,version:browser.version(),split,all:summarize(rows)}
  if(shard)report.shard=shard
  if(fast)report.fast=true
  for(const name of ['dev','test','overlap','other']){
    const set=rows.filter(r=>name==='overlap'?r.overlap:name==='other'?r.overlap===false:r.group===name)
    if(set.length)report[name]=summarize(set)
  }
  console.log(JSON.stringify(report))
  writeFileSync(join(out,'summary.json'),JSON.stringify(report,null,2))
  assert.ok(rows.every(r=>r.stage==='done'),'Failures recorded in rows.json')
}finally{await browser.close()}
