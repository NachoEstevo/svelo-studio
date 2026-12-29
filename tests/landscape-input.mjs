// Run with the dev server and Playwright available separately.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function savedSelections() {
  const {openLibrary}=await import('/lib/library.js')
  const db=await openLibrary()
  try{
    const samples=[]
    for(const [id,x,y] of [[6,.65,.25],[5,.15,.4]]){
      const {history,cursor}=db.photos.find(p=>p.id==='demo-'+id).data
      for(const mask of history[cursor].settings.masks){
        const img=new Image()
        img.src=mask.bitmap
        await img.decode()
        const c=document.createElement('canvas')
        c.width=img.width
        c.height=img.height
        const paint=c.getContext('2d')
        paint.drawImage(img,0,0)
        const read=(x,y)=>paint.getImageData(x*c.width,y*c.height,1,1).data[0]
        samples.push([mask.label,read(x,y),read(.7,.75),read(.92,.05)])
      }
    }
    return samples
  }finally{db.dispose()}
}

async function exercise(page) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    const post=Worker.prototype.postMessage
    window.inferences=[]
    Worker.prototype.postMessage=function(data,...args){
      if(data?.scene)window.inferences.push([data.kind,!!data.cached])
      return post.call(this,data,...args)
    }
  })
  await page.goto(origin+'?sample=1')
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  async function select(photo){
    await click('.thumb[title="'+photo+'.jpg"]')
    await loc('#busy').waitFor({state:'hidden'})
  }
  async function mask(kind,count){
    await click('[data-select='+kind+']')
    await loc('.mask-row').nth(count-1).waitFor()
    await loc('#storage-warning[aria-busy="false"]').waitFor({state:'attached'})
  }
  await loc('#hist').waitFor()
  await select('Bow Lake')
  await page.keyboard.press('Control+k')
  await loc('#tool-query').fill('mountains')
  await page.keyboard.press('Enter')
  await mask('mountains',1)
  await click('#more-scenery')
  await mask('water',2)
  await select('Tokyo')
  if(!await loc('#more-scenery').isVisible())await page.keyboard.press('m')
  await click('#more-scenery')
  await mask('buildings',1)
  assert.deepEqual(await page.evaluate(()=>window.inferences),[
    ['mountains',false],['water',true],['buildings',false]
  ])
  await page.reload()
  await loc('#hist').waitFor()
  const samples=await page.evaluate(savedSelections)
  console.log(samples)
  assert.deepEqual(samples.map(s=>s[0]),['Mountains','Water','Buildings'])
  const [peaks,lake,city]=samples
  assert.ok(peaks[1]>220&&peaks[2]<20&&peaks[3]<20)
  assert.ok(lake[1]<20&&lake[2]>220&&lake[3]<20)
  assert.ok(city[1]>220&&city[3]<20)
  assert.deepEqual(errors,[])
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1366,height:900}})
  try{
    await exercise(page)
  }catch(e){
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT})
    throw e
  }finally{await browser.close()}
}
