// Optional browser regression using a known clean background. The two
// faint wires have opposite signs, so a stale measurement is easy to spot.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

function crossedWires(arc=false) {
  const c=document.createElement('canvas')
  c.width=1024
  c.height=640
  const ctx=c.getContext('2d')
  for(const [y,height,delta] of [[0,640,0],[238,4,-10],[398,4,10]]){
    for(let x=0;x<1024;x+=32){
      const value=(x%64===0?96:176)+delta
      ctx.fillStyle='rgb('+[value,value,value]+')'
      ctx.fillRect(x,y,32,height)
    }
  }
  if(arc){
    ctx.beginPath()
    ctx.moveTo(64,100)
    ctx.quadraticCurveTo(512,136,960,100)
    ctx.lineWidth=1.15
    ctx.strokeStyle='#121212'
    ctx.stroke()
  }
  return c.toDataURL().split(',')[1]
}

async function current() {
  const {openLibrary}=await import('/lib/library.js')
  const db=await openLibrary()
  try{
    const {history,cursor}=db.photos.find(p=>p.id===db.activeId).data
    return history[cursor].settings.heals
  }finally{db.dispose()}
}

async function inspect(url) {
  const picture=await createImageBitmap(await (await fetch(url)).blob())
  const c=document.createElement('canvas')
  c.width=picture.width
  c.height=picture.height
  const ctx=c.getContext('2d')
  ctx.drawImage(picture,0,0)
  picture.close()
  const rgb=ctx.getImageData(0,0,c.width,c.height).data
  let total=0,edge=0,count=0
  for(let y=238;y<242;y++)for(let x=128;x<896;x++){
    const error=Math.abs(rgb[4*(x+y*c.width)]-rgb[4*(x+220*c.width)])
    total+=error
    if(x%32===31||x%32===0){edge+=error;count++}
  }
  return {mean:total/(768*4),edge:edge/count,hash:[...new Uint8Array(await crypto.subtle.digest('SHA-256',rgb))]}
}

async function exercise(page) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const loc=s=>page.locator(s),click=s=>loc(s).click(),key=s=>page.keyboard.press(s)
  const marks=()=>page.evaluate(current)
  const at=(r,x,y)=>[r.x+x*r.width,r.y+y*r.height]
  async function drag(selector,x,y,u,v,cancel=false) {
    const el=loc(selector)
    await el.scrollIntoViewIfNeeded()
    const box=await el.boundingBox()
    await page.mouse.move(...at(box,x,y))
    await page.mouse.down()
    await page.mouse.move(...at(box,u,v),{steps:10})
    if(cancel){
      // A keyboard resize during a drag must never commit its draft.
      await key(']')
      if(selector!=='#surface')await key('ArrowRight')
      await key('Escape')
      await key('Shift')
      await page.mouse.move(...at(box,.95,.5))
    }
    await page.mouse.up()
  }
  async function save(selector) {
    const [d]=await Promise.all([page.waitForEvent('download'),click(selector)])
    const buffer=await readFile(await d.path())
    await d.delete()
    return {buffer,name:d.suggestedFilename(),mimeType:'application/octet-stream'}
  }
  async function exportPNG(){
    await click('#export')
    await loc('#format').selectOption('png')
    const {buffer}=await save('#download')
    const url=origin+'/tests/patch-result.png'
    await page.route(url,r=>r.fulfill({body:buffer,contentType:'image/png'}),{times:1})
    return page.evaluate(inspect,url)
  }
  await page.goto(origin+'?sample=1')
  await loc('#hist').waitFor()
  const file={name:'Crossed wires.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(crossedWires),'base64')}
  await loc('#files').setInputFiles(file)
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='Crossed wires.png')
  await loc('#zoom').selectOption('100')
  await key('q')
  assert.equal(await loc('#patch-snap').isChecked(),false)
  const width=loc('#patch-controls input[aria-label="Width (px) value"]')
  await width.fill('8')
  await width.press('Enter')
  await loc('#patch-shape button').filter({hasText:'Line'}).click()
  await drag('#surface',.08,.375,.92,.375,true)
  assert.deepEqual(await marks(),[])
  await drag('#surface',.08,.375,.92,.375)
  const [first]=await marks()
  assert.equal(first.mode,'auto')
  assert.equal(first.path.length,2)
  assert.ok(first.wireSignal?.[1]>.035)
  const clean=await exportPNG()
  assert.ok(clean.mean<1&&clean.edge<4,JSON.stringify(clean))

  await key(']')
  const [wider]=await marks()
  assert.ok(wider.radius>first.radius&&wider.wireSignal[1]>.035)
  await key('Control+z')
  assert.deepEqual(await marks(),[first])
  await drag('#patch-controls .width input[type=range]',.2,.5,.8,.5,true)
  await drag('#surface',first.x,first.y,.5,.625,true)
  assert.deepEqual(await marks(),[first])
  assert.equal(await width.inputValue(),'8')
  const slider=loc('#patch-controls .width input[type=range]')
  await slider.scrollIntoViewIfNeeded()
  const sliderBox=await slider.boundingBox()
  await page.mouse.move(...at(sliderBox,.43,.5))
  await page.mouse.down()
  await page.mouse.move(...at(sliderBox,.72,.5),{steps:6})
  await key('Tab')
  await page.mouse.move(...at(sliderBox,.46,.5))
  await page.mouse.up()
  assert.deepEqual(await marks(),[first])
  assert.equal(await width.inputValue(),'8')
  await loc('#surface').focus()
  // Return the thumb to its initial position. Chrome can omit change.
  // A subsequent edit must still preserve the unrounded radius and fit.
  const track=slider
  await track.scrollIntoViewIfNeeded()
  const box=await track.boundingBox()
  const position=await track.evaluate(r=>(+r.value-r.min)/(r.max-r.min))
  const thumbCenter=(r,f)=>[r.x+5.5+f*(r.width-11),r.y+r.height/2]
  const start=thumbCenter(box,position)
  await page.mouse.move(...start)
  await page.mouse.down()
  await page.mouse.move(...at(box,.7,.5),{steps:6})
  assert.notEqual(await width.inputValue(),'8')
  await page.mouse.move(...start,{steps:6})
  await page.mouse.up()
  assert.equal(await width.inputValue(),'8')
  const opacity=loc('#patch-controls input[aria-label="Opacity value"]')
  await opacity.fill('75')
  await opacity.press('Enter')
  assert.deepEqual(await marks(),[{...first,opacity:75}])
  await key('Control+z')
  assert.deepEqual(await exportPNG(),clean)
  // Widths 61 and 62 map to the same track position at this resolution.
  await width.fill('61')
  await width.press('Enter')
  const [wide]=await marks()
  await track.scrollIntoViewIfNeeded()
  const wideBox=await track.boundingBox()
  const widePos=await track.evaluate(r=>(+r.value-r.min)/(r.max-r.min))
  const thumb=thumbCenter(wideBox,widePos)
  await page.mouse.move(...thumb)
  await page.mouse.down()
  await page.mouse.move(...at(wideBox,.53,.5),{steps:6})
  await page.mouse.move(...thumb,{steps:6})
  await page.mouse.up()
  assert.equal(await width.inputValue(),'61')
  await opacity.fill('73')
  await opacity.press('Enter')
  assert.deepEqual(await marks(),[{...wide,opacity:73}])
  await key('Control+z')
  await key('Control+z')
  assert.deepEqual(await marks(),[first])
  await drag('#surface',first.x,first.y,.5,.625)
  const [moved]=await marks()
  assert.ok(moved.wireSignal?.[1]<-.035)
  await page.keyboard.down('Alt')
  await page.mouse.click(...at(await loc('#surface').boundingBox(),.5,.72))
  await page.keyboard.up('Alt')
  const [manual]=await marks()
  assert.equal(manual.mode,'heal')
  assert.equal(manual.wireSignal,undefined)
  for(const mode of ['Clone','Auto']){
    await loc('#patch-modes button').filter({hasText:mode}).click()
    const [patch]=await marks()
    assert.equal(patch.mode,mode.toLowerCase())
    assert.deepEqual(patch.wireSignal,mode==='Auto'?moved.wireSignal:undefined)
  }
  for(let i=0;i<4;i++)await key('Control+z')
  assert.deepEqual(await marks(),[first])
  await key('Control+s')
  const project=await save('#project-save')
  await loc('#files').setInputFiles(project)
  await click('#project-restore')
  await loc('#dialog').waitFor({state:'hidden'})
  await loc('#busy').waitFor({state:'hidden'})
  await page.reload()
  await loc('#hist').waitFor()
  assert.deepEqual(await marks(),[first])
  assert.deepEqual(await exportPNG(),clean)
  await key('Control+y')
  assert.deepEqual(await marks(),[moved])
  await key('q')
  await width.fill('14')
  await drag('#surface',.08,.375,.92,.375)
  const both=await marks()
  assert.deepEqual(both.map(h=>h.radius),[14/1.28,14/1.28])
  assert.ok(both[0].wireSignal?.[1]<-.035&&both[1].wireSignal?.[1]>.035)
  await loc('#patch-snap').check()
  await loc('#patch-pins').uncheck()
  await drag('#surface',.08,243/640,.92,243/640)
  const snapped=await marks()
  assert.deepEqual(snapped.slice(0,2),both)
  assert.ok(Math.abs(snapped[2].y*640-240)<.25)
  await key('Control+z')
  assert.deepEqual(await marks(),both)
  const arc=await page.evaluate(crossedWires,true)
  await loc('#files').setInputFiles({...file,name:'Hanging wire.png',buffer:Buffer.from(arc,'base64')})
  await loc('#filename').filter({hasText:'Hanging wire.png'}).waitFor()
  await loc('#busy').waitFor({state:'hidden'})
  if(!await loc('#wire-preset').isVisible())await key('q')
  await loc('#zoom').selectOption('100')
  await click('#wire-preset')
  const hint=loc('#optics-panel .retouch > .hint').first()
  assert.equal(await loc('#wire-preset').getAttribute('aria-pressed'),'true')
  assert.match(await hint.innerText(),/fit its curve and width/)
  const line=()=>drag('#surface',64/1024,98/640,960/1024,98/640)
  await line()
  const [fitted]=await marks()
  assert.ok(fitted.path.length>2&&Math.abs(fitted.y*640-118)<1)
  assert.ok(fitted.radius*1.28<5)
  await key('Control+z')
  assert.deepEqual(await marks(),[])
  await key('Control+y')
  assert.deepEqual(await marks(),[fitted])
  await key('Control+z')
  await click('#wire-preset')
  await width.fill('6')
  await width.press('Enter')
  assert.equal(await loc('#wire-preset').getAttribute('aria-pressed'),'false')
  assert.doesNotMatch(await hint.innerText(),/fit its curve and width/)
  await line()
  assert.equal((await marks())[0].radius,6/1.28)
  assert.deepEqual(errors,[])
  return {mean:clean.mean,edge:clean.edge}
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1600,height:1140}})
  try{console.log(name,'Patch input passed',await exercise(page))}
  catch(e){
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT})
    throw e
  }finally{await browser.close()}
}
