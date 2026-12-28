// Opt-in check of the People advisory on disjoint COCO val2017 splits.
// Keep source photos and annotations outside the repository.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import probes from '../docs/face-check/probes.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const {COCO_INSTANCES,COCO_PHOTOS,PPM100,TUNE}=process.env
if(!COCO_INSTANCES||!COCO_PHOTOS)throw Error('Set COCO_INSTANCES and COCO_PHOTOS. See docs/compose-matte.md.')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const split=TUNE?'tuning':'evaluation'

async function collect(){
  const {images,annotations}=JSON.parse(await readFile(COCO_INSTANCES,'utf8'))
  const area=new Map(),used=new Set(probes.map(p=>p.id)),counts={},suite=[]
  for(const a of annotations)if(a.category_id===1)
    area.set(a.image_id,Math.max(area.get(a.image_id)||0,a.area))
  for(const image of images.sort((a,b)=>a.id-b.id)){
    const {id,width,height,license}=image
    if(used.has(id)||![4,5].includes(license))continue
    const size=(area.get(id)||0)/(width*height)
    const group=size>=.25?'large':size>=.05?'medium':size>=.005?'small':size?'tiny':'negative'
    const n=counts[group]||0
    if(n>=(group==='negative'?160:80))continue
    counts[group]=n+1
    const file=join(COCO_PHOTOS,String(id).padStart(12,'0')+'.jpg')
    suite.push({id,file,group,split:n%2?'evaluation':'tuning'})
  }
  const groups=suite.map(r=>[r.id,r.group,r.split].join('/')).join('\n')
  assert.equal(createHash('sha256').update(groups).digest('hex'),
    '2e3a07eb65edc5787bcad123828d39472ce8df0a9238a6c6aa7b356419a1f01d','Unexpected COCO split')
  const chosen=suite.filter(r=>r.split===split)
  if(PPM100){
    const dir=join(PPM100,'image')
    const names=(await readdir(dir)).filter(name=>name.endsWith('.jpg')).sort()
    assert.equal(names.length,100)
    for(const name of names)chosen.push({group:'portraits',file:join(dir,name)})
  }
  return chosen
}

async function install(){
  const {selectObject}=await import('/lib/compose/selection.js')
  window.measure=async id=>{
    const photo=await createImageBitmap(await (await fetch('/qa/photos/'+id)).blob())
    let uncertain=false
    try{
      const matte=await selectObject(photo,'people',null,null,()=>{uncertain=true})
      matte.width=matte.height=0
      return {candidate:true,uncertain}
    }catch(error){
      if(!error.message.startsWith('No clear selection'))throw error
      return {candidate:false,uncertain}
    }finally{photo.close()}
  }
}

const fixtures=await collect()
for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage(),results={}
    await page.route('**/qa/photos/*',route=>{
      const item=fixtures[Number(route.request().url().split('/').at(-1))]
      return item?route.fulfill({path:item.file}):route.abort()
    })
    await page.goto(origin+'/tests/mask-corpus.html')
    await page.evaluate(install)
    for(const [i,item] of fixtures.entries()){
      const data=await page.evaluate(id=>window.measure(id),i)
      if(!data.candidate)assert.equal(data.uncertain,false)
      const row=results[item.group]??={photos:0,candidates:0,warnings:0}
      row.photos++
      if(data.candidate){
        row.candidates++
        if(data.uncertain)row.warnings++
      }
    }
    console.log(engine,browser.version(),split)
    console.table(results)
    assert.ok(results.negative.warnings>=results.negative.candidates*.5)
    assert.ok(results.medium.candidates+results.large.candidates>=70)
    assert.ok(results.medium.warnings+results.large.warnings<=5)
    if(PPM100)assert.deepEqual(results.portraits,{photos:100,candidates:100,warnings:0})
  }finally{await browser.close()}
}
