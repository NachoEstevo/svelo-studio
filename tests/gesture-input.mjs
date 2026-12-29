// Optional integration check with fresh, isolated libraries and the bundled Fitz Roy photo.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

// Read what was actually drawn, including transient overlays. A canceled
// gesture can leave a visible change without creating a history entry.
async function frame() {
  await new Promise(requestAnimationFrame)
  await new Promise(requestAnimationFrame)
  const canvas=document.getElementById('preview'),gl=canvas.getContext('webgl2')
  const {width:w,height:h}=canvas
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
  const data=new Uint8Array(w*h*4)
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data)
  if(gl.getError()!==gl.NO_ERROR)throw Error('Could not read the preview.')
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return w+'×'+h+' '+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
}

async function revision() {
  const {openLibrary}=await import('/lib/library.js')
  const db=await openLibrary()
  try{
    const {history,cursor}=db.photos.find(p=>p.id===db.activeId).data
    return [cursor,history.length,history[cursor].label]
  }finally{db.dispose()}
}

async function exercise(page,chrome) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s),click=s=>loc(s).click()
  const key=s=>page.keyboard.press(s)
  const field=name=>loc('#panel input[aria-label="'+name+' value"]')
  const snapshot=async()=>[await page.evaluate(frame),...await page.evaluate(revision)]
  async function set(name,n) {
    const control=field(name)
    await control.click()
    await control.fill(String(n))
    await control.press('Enter')
  }
  const at=(r,x,y)=>[r.x+r.width*x,r.y+r.height*y]
  async function drag(selector,x,y,u,v,shortcut) {
    const el=loc(selector)
    await el.scrollIntoViewIfNeeded()
    const r=await el.boundingBox()
    await page.mouse.move(...at(r,x,y))
    await page.mouse.down()
    await page.mouse.move(...at(r,u,v),{steps:6})
    if(shortcut)await key(shortcut)
    await page.mouse.up()
  }
  const brush=shortcut=>drag('.masks-area',.24,.34,.52,.39,shortcut)
  const slide=(name,end,shortcut)=>drag('#panel input[type=range][aria-label="'+name+'"]',.38,.5,end,4,shortcut)
  await page.goto(origin+'?sample=1')
  await loc('#hist').waitFor()
  await key('m')
  await click('#new-brush')
  await set('Exposure',1.25)
  const before=await snapshot()
  // Svelo's Copy settings button uses only the studio's internal buffer.
  // Reapplying this grade must not capture an unfinished stroke.
  await click('#file-menu')
  await click('#copy')
  assert.ok(await loc('#paste').isEnabled())
  for(const shortcut of ['Escape','Control+z','Control+v','e']){
    await brush(shortcut)
    assert.deepEqual(await snapshot(),before,shortcut)
    if(shortcut==='e')await key('m')
  }
  await brush()
  assert.ok(await loc('#show-mask').isChecked())
  await key('o')
  const painted=await snapshot()
  assert.notEqual(painted[0],before[0])
  assert.equal(painted.at(-1),'Paint stroke')
  for(const mode of ['Erase','Intersect']){
    await loc('#mask-controls .tabs button').filter({hasText:mode}).click()
    await brush('Escape')
    assert.deepEqual(await snapshot(),painted,mode)
  }
  // Leave the native range while dragging. Release outside the track.
  await slide('Exposure',.81,'Escape')
  assert.deepEqual(await snapshot(),painted)
  await slide('Exposure',.81)
  const adjusted=await snapshot()
  assert.notEqual(adjusted[0],painted[0])
  assert.equal(adjusted[1],painted[1]+1)
  // A pointer released outside its slider must free the next tool.
  await loc('#mask-controls .tabs button').filter({hasText:'Paint'}).click()
  await drag('.masks-area',.46,.63,.72,.58)
  await key('o')
  const twice=await snapshot()
  assert.notEqual(twice[0],adjusted[0])
  assert.equal(twice[1],adjusted[1]+1)
  assert.equal(twice.at(-1),'Paint stroke')
  await page.locator('#storage-warning[aria-busy="false"]').waitFor({state:'attached'})
  await page.reload()
  await loc('#hist').waitFor()
  assert.deepEqual(await snapshot(),twice,'Reload after painting')
  await key('r')
  await drag('.crop-box [data-drag=w]',.5,.5,6,.5,'m')
  assert.deepEqual(await snapshot(),twice,'Switch tools while cropping')
  await click('#replace-sky')
  await click('[data-sky=rose]')
  await loc('#sky-move').waitFor()
  const sky=await snapshot()
  await drag('.move-sky',.24,.34,.48,.39,'Escape')
  assert.deepEqual(await snapshot(),sky,'Move sky')
  await click('#new-linear')
  await set('Exposure',.6)
  const linear=await snapshot()
  await brush('m')
  assert.deepEqual(await snapshot(),linear,'Rebuild the panel during a gradient drag')
  await click('#new-radial')
  await set('Exposure',-.8)
  const radial=await snapshot()
  await brush('Escape')
  assert.deepEqual(await snapshot(),radial,'Radial reshape')
  if(chrome){
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true})
    const r=await loc('.masks-area').boundingBox()
    const touch=async(type,x,y)=>{
      const [u,v]=at(r,x,y)
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[{x:u,y:v,id:1}]})
    }
    await touch('touchStart',.24,.34)
    await touch('touchMove',.52,.39)
    assert.notEqual(await page.evaluate(frame),radial[0])
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
    assert.deepEqual(await snapshot(),radial,'Touch cancellation')
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false})
    await cdp.detach()
  }
  await click('.mask-range:not(.combine) summary')
  await slide('Hue center',.68,'Escape')
  assert.equal(await field('Hue width').inputValue(),'180')
  assert.deepEqual(await snapshot(),radial,'Cancel automatic hue width')
  await set('Bright limit',52)
  const limited=await snapshot()
  await slide('Dark limit',.85,'Escape')
  assert.equal(await field('Bright limit').inputValue(),'52')
  assert.deepEqual(await snapshot(),limited,'Cancel coupled lightness limits')
  await key('d')
  await page.mouse.click(...at(await loc('#surface').boundingBox(),.7,.24))
  await loc('#show-range').waitFor()
  await key('c')
  const split=await snapshot()
  await key('Shift+O')
  await key('Shift+O')
  assert.equal(await loc('#selection-style').inputValue(),'2')
  assert.ok(await loc('#show-range').isChecked())
  assert.equal(await loc('#compare').getAttribute('aria-pressed'),'true')
  assert.notEqual(await page.evaluate(frame),split[0],'Show range on the edited half')
  await key('o')
  assert.deepEqual(await snapshot(),split,'Selection previews stay out of history')
  await key('c')
  await click('#remove-point')
  await click('#undo')
  await loc('#show-range').waitFor()
  assert.equal(await loc('#cancel-point').count(),0)
  await key('Shift+O')
  assert.ok(await loc('#show-range').isChecked())
  assert.deepEqual(errors,[])
  return 'Gesture checks passed'
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1500,height:1100}})
  try{
    console.log(name,browser.version(),await exercise(page,name==='chrome'))
  }catch(e){
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT})
    throw e
  }finally{await browser.close()}
}
