// Exercise the real editor in a fresh local browser context. A source server
// and a separate Playwright install are sufficient. No hosted service needed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const photo=id=>fileURLToPath(new URL('../assets/photos/'+id+'.jpg',import.meta.url))

async function checkUI(page,touch){
  const el=selector=>page.locator(selector)
  const button=id=>el('#compose [data-cmd="'+id+'"]').first()
  const tool=id=>el('.cp-rail [data-cmd="'+id+'"]').click()
  const choose=(field,value)=>el('[data-pref="'+field+'"]').selectOption(value)
  const key=k=>page.keyboard.press(k)
  const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  async function settle(){
    await el('#cp-busy').waitFor({state:'hidden'})
    await frames()
  }
  async function run(id){
    await button(id).click()
    await settle()
  }
  async function open(){
    await el('#compose-open').click()
    await el('#cp-board').waitFor()
    await settle()
    await el('#cp-frame').waitFor()
  }
  async function place(file){
    await el('#cp-images').setInputFiles(file)
    await settle()
    await el('#cp-frame').waitFor()
    return el('#cp-frame').boundingBox()
  }
  const pos=(frame,[x,y])=>[frame.x+x*frame.width,frame.y+y*frame.height]
  async function drag(frame,path){
    await page.mouse.move(...pos(frame,path[0]))
    await page.mouse.down()
    for(const p of path.slice(1))await page.mouse.move(...pos(frame,p),{steps:5})
    await page.mouse.up()
    await settle()
  }
  async function probe(inside,outside,selector='#cp-tint canvas'){
    const values=await el(selector).evaluate((canvas,points)=>points.map(([x,y])=>
      canvas.getContext('2d').getImageData(Math.floor(x*canvas.width),Math.floor(y*canvas.height),1,1).data[3]
    ),[inside,outside])
    assert.ok(values[0]>155&&values[1]<60,'Expected coverage at '+inside+' and a hole at '+outside+'. Got '+values)
  }

  await page.goto(origin+'?sample=1')
  await page.waitForFunction(()=>document.getElementById('filename')?.textContent.includes('Fitz Roy')&&document.getElementById('busy').hidden)
  await open()
  await button('sky').click()
  await el('#cp-stop').click()
  await settle()
  assert.equal(await el('.cp-matte').count(),0)
  assert.ok(await button('undo').isDisabled())
  await run('detect')
  const sky=[.2,.06],rock=[.22,.8]
  await probe(sky,rock,'#cp-canvas')
  await key('o')
  await probe(sky,rock)
  await run('focus')
  assert.ok(await el('#cp-tint').isHidden())
  await probe(sky,rock,'#cp-canvas')
  await key('Escape')
  await settle()
  await probe(sky,rock)
  await run('invert')
  await probe(rock,sky)
  await run('undo')
  await probe(sky,rock)
  await run('redo')
  await probe(rock,sky)
  await run('move')
  await key('o')
  await settle()
  assert.ok(await el('#cp-tint').isVisible())
  await probe(rock,sky)
  await run('move')
  await button('behind').click()
  assert.equal(await el('#cp-foreground').inputValue(),'mask')
  await el('#cp-title').fill('RIDGE')
  await el('#cp-behind-form button').click()
  await settle()
  const stack=()=>el('#cp-layers .cp-pick span').allTextContents()
  const layers=await stack()
  assert.deepEqual(layers.slice(0,2),['Foreground','RIDGE'])
  assert.equal(layers.length,3)
  await button('develop').click()
  await el('#compose').waitFor({state:'detached'})
  await open()
  assert.deepEqual(await stack(),layers)
  if(await el('#cp-stack-tab').isVisible())await el('#cp-stack-tab').click()
  await el('.cp-matte').click()
  await run('overlay')
  await probe(rock,sky)
  console.log('Sky, cancel, invert, history, text behind foreground and local restore passed')

  const jacket=[.44,.5],hiker=await place(photo(8))
  await tool('subject')
  await page.touchscreen.tap(...pos(hiker,jacket))
  await settle()
  await run('overlay')
  await probe(jacket,sky)
  await drag(hiker,[[.37,.31],[.53,.8]])
  await probe(jacket,sky)
  await run('cutout')
  assert.equal((await stack())[0],'Foreground')
  const portrait=await place(photo('portrait'))
  await tool('subject')
  await choose('kind','face')
  const cheek=[.494,.517],corner=[.04,.04]
  await page.mouse.click(...pos(portrait,cheek))
  await settle()
  await run('overlay')
  await probe(cheek,corner)
  for(const [kind,inside,outside] of [['hair',[.5,.18],[.5,.84]],['people',[.5,.84],corner],['skin',cheek,corner]]){
    await choose('kind',kind)
    await run('detect')
    await probe(inside,outside)
  }
  console.log('Tap, box, lift, click one face and switch regions passed')

  const data=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=600
    c.height=400
    const ctx=c.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,600,400)
    ctx.fillStyle='navy'
    ctx.fillRect(240,0,120,400)
    return c.toDataURL().split(',')[1]
  })
  const frame=await place({name:'Stripe.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
  const left=[.25,.5],right=[.75,.5],middle=[.5,.5]
  await key('a')
  await page.mouse.click(...pos(frame,left))
  await settle()
  await run('overlay')
  await probe(left,right)
  await el('[data-pref="contiguous"]').uncheck()
  await page.mouse.click(...pos(frame,left))
  await settle()
  await probe(right,middle)
  await key('b')
  const display=await el('#cp-tint canvas').elementHandle()
  const stroke=[[.25,.38],[.25,.62]]
  await drag(frame,stroke)
  await probe(right,left)
  assert.ok(await display.evaluate(c=>c.isConnected),'Brush replaced overlay canvas')
  await page.keyboard.down('Alt')
  await drag(frame,stroke)
  await page.keyboard.up('Alt')
  await probe(left,middle)
  await page.mouse.move(...pos(frame,left))
  await page.mouse.down()
  await frames()
  await probe(right,left)
  await key('Escape')
  await page.mouse.up()
  await settle()
  await probe(left,middle)
  await run('remove-mask')
  await drag(frame,stroke)
  await run('overlay')
  await probe(right,left)
  console.log('Color, disconnected matches, brush, Alt, cancel, overlay reuse and initial erase passed')

  await tool('shape')
  await drag(frame,[[.1,.1],[.6,.9]])
  await probe(left,right)
  await choose('shape','ellipse')
  await run('combine-add')
  await drag(frame,[[.68,.39],[.82,.61]])
  await probe(right,[.68,.39])
  assert.equal(await el('[data-cmd^="combine-"].active').getAttribute('data-cmd'),'combine-replace')
  await choose('shape','lasso')
  await run('combine-subtract')
  const triangle=[[.18,.35],[.32,.35],[.25,.7]]
  if(touch){
    for(const [i,p] of triangle.entries()){
      const [x,y]=pos(frame,p)
      await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]})
    }
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await settle()
  }else await drag(frame,triangle)
  await probe(right,left)
  await choose('shape','rectangle')
  await run('combine-intersect')
  await drag(frame,[[.45,.12],[.95,.87]])
  await probe(right,[.16,.28])
  for(const cmd of ['grow','shrink','feather'])await run(cmd)
  await probe(right,left)
  await run('move')
  await run('flipX')
  await tool('shape')
  await drag(frame,[[.12,.15],[.38,.82]])
  await run('overlay')
  await probe(right,left)
  console.log('Rectangle, ellipse, lasso, add, subtract, intersect, edges and flipped layer passed')
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=await (engine==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch())
  const isMobile=!!process.env.QA_MOBILE
  const viewport=isMobile?{width:390,height:844}:{width:1380,height:880}
  const page=await browser.newPage({viewport,isMobile,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  try{
    console.log(engine,browser.version(),viewport)
    await checkUI(page,engine==='chrome'?await page.context().newCDPSession(page):null)
    assert.deepEqual(errors,[])
  }catch(error){
    console.error('Page errors',errors,'Last notification',await page.locator('#toast').textContent({timeout:1000}).catch(()=>''))
    if(process.env.QA_SCREENSHOT)await page.screenshot({path:process.env.QA_SCREENSHOT})
    throw error
  }finally{await browser.close()}
}
