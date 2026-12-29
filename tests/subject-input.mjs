// Optional integration check. Each browser uses its own temporary library.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function inspectMasks() {
  const {openLibrary}=await import('/lib/library.js')
  const db=await openLibrary()
  try{
    const {history,cursor}=db.photos.find(p=>p.id==='demo-8').data
    const {masks}=history[cursor].settings
    return await Promise.all(masks.map(async mask=>{
      const image=new Image()
      image.src=mask.bitmap
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=image.width
      canvas.height=image.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0)
      const sample=(x,y)=>ctx.getImageData(x*image.width,y*image.height,1,1).data[0]
      return [mask.label,mask.strokes.length,sample(.44,.5),sample(.22,.8)]
    }))
  }finally{db.dispose()}
}

async function exercise(page) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  const key=s=>page.keyboard.press(s)
  const rows=loc('.mask-row')
  await page.goto(origin+'?sample=1')
  await loc('#hist').waitFor()
  await click('.thumb[title="Torres del Paine.jpg"]')
  await loc('#busy').waitFor({state:'hidden'})
  await key('m')
  async function drag(a,b,u,v) {
    const {x,y,width,height}=await loc('.masks-area').boundingBox()
    await page.mouse.move(x+a*width,y+b*height)
    await page.mouse.down()
    await page.mouse.move(x+u*width,y+v*height,{steps:6})
  }
  await click('#new-subject')
  await drag(.37,.31,.53,.8)
  await loc('.subject-box').waitFor()
  await key('Escape')
  await page.mouse.up()
  assert.equal(await loc('.subject-box').count(),0)
  assert.equal(await rows.count(),0)
  await click('#new-subject')
  await drag(.37,.31,.53,.8)
  await page.mouse.up()
  await rows.first().waitFor()
  await key('Shift+O')
  assert.equal(await loc('#selection-style').inputValue(),'1')
  await key('o')
  await key('r')
  await loc('#crop-aspect').selectOption('1')
  await key('m')
  await loc('#zoom').selectOption('75')
  await click('#new-subject')
  await page.mouse.move(500,500)
  await page.keyboard.down('Space')
  await drag(.5,.5,.5,.45)
  await page.mouse.up()
  await page.keyboard.up('Space')
  assert.equal(await loc('.subject-box').count(),0)
  await drag(.55,.80,.30,.30)
  await loc('.subject-box').waitFor()
  await page.mouse.up()
  await rows.nth(1).waitFor()
  await click('#new-subject')
  await drag(.40,.5,.401,.5)
  await page.mouse.up()
  await rows.nth(2).waitFor()
  await page.locator('#storage-warning[aria-busy="false"]').waitFor({state:'attached'})
  await page.reload()
  await loc('#hist').waitFor()
  const masks=await page.evaluate(inspectMasks)
  assert.equal(masks.length,3)
  for(const mask of masks){
    assert.deepEqual(mask.slice(0,2),['Subject',0])
    assert.ok(mask[2]>235&&mask[3]<10,JSON.stringify(mask))
  }
  assert.deepEqual(errors,[])
  return masks
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1500,height:1100}})
  try{
    console.log(name,browser.version(),await exercise(page))
  }catch(e){
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT})
    throw e
  }finally{await browser.close()}
}
