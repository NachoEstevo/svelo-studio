import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {createPng16} from '../lib/png16.js'
import {readRow} from './read-png.js'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

const width=1024,height=576
const original=new Uint16Array(width*height*4)
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const wire=y>=287&&y<290&&x>100&&x<925
  const spot=(x-256)**2+(y-144)**2<3**2
  const t=(x-128)/768
  const arc=t>=0&&t<=1?Math.min(1,Math.abs(y-434-64*t*(1-t))):1
  original.set(wire||spot?[0,0,0,65535]:[(12003+x*40)*arc,(23643+y*48)*arc,48801*arc,65535],4*(y*width+x))
}
const png=createPng16(width,height,'display-p3')
await png.write({x:0,y:0,w:width,h:height},original)
const buffer=Buffer.from(await (await png.finish()).arrayBuffer())

async function check(page,engine){
  page.setDefaultTimeout(16000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))})
  const cmd=id=>page.locator('#compose [data-cmd="'+id+'"]').first().click()
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  const layers=()=>page.locator('.cp-layer').count()
  const color=()=>page.locator('#cp-canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data))
  await page.goto(origin+'?sample=1')
  await page.waitForSelector('#hist')
  await page.setInputFiles('#files',{name:'wire.png',mimeType:'image/png',buffer})
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='wire.png'&&document.querySelector('#busy').hidden)
  await page.click('#compose-open')
  await ready()
  await cmd('retouch')
  await ready()
  const b=await page.locator('#cp-canvas').boundingBox()
  const point=(x,y)=>[b.x+b.width*x,b.y+b.height*y]
  const mid=point(.5,.5)
  const click=(x,y)=>page.mouse.click(...point(x,y))
  const size=page.locator('[data-pref=patchSize]')
  const preset=page.locator('[data-cmd=patch-wire]')
  assert.equal(await size.inputValue(),'12')
  await page.mouse.move(...mid)
  await page.keyboard.down('Alt')
  await page.mouse.wheel(0,-100)
  await page.keyboard.up('Alt')
  await page.waitForFunction(()=>+document.querySelector('[data-pref=patchSize]').value>12)
  assert.equal(await page.locator('#cp-zoom').innerText(),'Fit')
  await page.locator('#cp-opacity').fill('50')
  assert.equal(await size.count(),0)
  await page.locator('#cp-opacity').fill('100')
  await cmd('patch-wire')
  assert.equal(await size.inputValue(),'8')
  assert.equal(await preset.getAttribute('aria-pressed'),'true')
  assert.equal(await page.isChecked('[data-pref=patchSnap]'),true)
  await size.fill('10')
  assert.equal(await preset.getAttribute('aria-pressed'),'false')
  assert.ok((await color())[2]<10)
  const draw=async cancel=>{
    await page.mouse.move(...point(.09,.5))
    await page.mouse.down()
    await page.mouse.move(...point(.91,.5),{steps:6})
    await page.evaluate(()=>new Promise(requestAnimationFrame))
    assert.match(await page.locator('#cp-retouch-mark>path').getAttribute('d'),/^M[^L]+L[^L]+$/)
    if(cancel)await page.keyboard.press('Escape')
    await page.mouse.up()
    await ready()
  }
  await draw(true)
  assert.equal(await layers(),1)
  await draw(false)
  assert.equal(await layers(),2)
  assert.ok((await color())[2]>160)
  assert.equal(await page.locator('.cp-layer').first().locator('.cp-pick span').innerText(),'Patch')
  await cmd('undo')
  await ready()
  assert.ok((await color())[2]<10)
  await cmd('redo')
  await ready()
  assert.ok((await color())[2]>160)
  await cmd('patch-heal')
  await cmd('patch-brush')
  await cmd('patch-source')
  await click(.55,.25)
  await page.waitForSelector('#cp-retouch-mark g:not([hidden])',{state:'attached'})
  await click(.25,.25)
  await ready()
  assert.equal(await layers(),3)
  await cmd('develop')
  await page.waitForSelector('#compose',{state:'hidden'})
  await page.click('#compose-open')
  await ready()
  assert.equal(await layers(),3)
  await cmd('retouch')
  await cmd('patch-clone')
  await page.keyboard.down('Alt')
  await click(.125,.125)
  await page.keyboard.up('Alt')
  await page.mouse.click(...mid)
  await ready()
  assert.equal(await layers(),4)
  assert.ok((await color())[0]<94)
  await page.keyboard.press('q')
  await page.waitForSelector('#cp-board[data-tool=move]')
  await page.keyboard.press('q')
  await page.waitForSelector('#cp-board[data-tool=retouch]')
  // A manual width must keep the straight stroke even when the value
  // returns to 8. Only the explicit preset should follow the hanging wire.
  const arc=async()=>{
    await page.mouse.move(...point(.125,.75))
    await page.mouse.down()
    await page.mouse.move(...point(.875,.75),{steps:8})
    await page.mouse.up()
    await ready()
    assert.equal(await layers(),5)
  }
  const blue=()=>page.locator('#cp-canvas').evaluate(c=>
    c.getContext('2d').getImageData(c.width/2,c.height*450/576,1,1).data[2])
  await cmd('patch-auto')
  await cmd('patch-wire')
  await size.fill('10')
  await size.fill('8')
  assert.equal(await preset.getAttribute('aria-pressed'),'false')
  await arc()
  const straight=await blue()
  await cmd('undo')
  await ready()
  assert.equal(await layers(),4)
  assert.equal(await blue(),straight)
  await cmd('patch-wire')
  await arc()
  assert.ok(await blue()>straight+30,'The preset did not follow the middle of the wire')
  await cmd('export')
  await page.selectOption('#cp-out [name=format]','png16')
  await page.selectOption('#cp-out [name=colorSpace]','display-p3')
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-out-save')])
  const result=new Blob([await readFile(await file.path())])
  const curved=await readRow(result,width,450,true)
  assert.ok(Math.abs(curved[4*512+2]-48801)<5,'Wire arc missing in the 16-bit export')
  assert.deepEqual(curved.slice(0,40),Array.from(original.slice(width*450*4,width*450*4+40)))
  const healed=await readRow(result,width,144,true)
  assert.ok(Math.abs(healed[4*256+2]-48801)<3,'Heal left a dark mark')
  assert.ok(Math.abs(healed[4*256]-22243)<2500,'Heal failed to match the surrounding color')
  const row=await readRow(result,width,288,true)
  for(const x of [128,512,613,820]){
    assert.ok(Math.abs(row[4*x+2]-48801)<3,'Native blue lost at '+x+' '+row[4*x+2])
    const expected=12003+(x===512?128:x)*40
    assert.ok(Math.abs(row[4*x]-expected)<90,'Unexpected red at '+x+' '+row[4*x])
  }
  assert.deepEqual(row.slice(0,40),Array.from(original.slice(width*288*4,width*288*4+40)))
  assert.deepEqual(errors,[])
  console.log(engine,'PASS: Patch, fitted wire, manual width, Heal, Clone, cancel, undo, redo, reopen, tiled P3 PNG16')
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  try{await check(page,engine)}
  catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-retouch.jpg'})
    console.log((await page.locator('body').innerText()).slice(-480))
    throw error
  }finally{await browser.close()}
}
