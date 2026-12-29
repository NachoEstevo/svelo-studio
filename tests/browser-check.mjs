// Optional local smoke test. See docs/browser-check for a disposable
// Playwright setup, the separate iOS Simulator run and coverage limits.
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {inflateSync} from 'node:zlib'
import {decodePng16} from '../lib/png-input.js'

const require=createRequire(import.meta.url)
const {chromium,webkit,firefox,devices}=require(process.env.PLAYWRIGHT||'playwright')
const portrait=fileURLToPath(new URL('../assets/photos/portrait.jpg',import.meta.url))
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const kinds=process.argv.slice(2)
if(!kinds.length)kinds.push('chrome')
const mobile={android:'Pixel 5',iphone:'iPhone 13'}
const braveDefault='/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'

async function launch(kind,home) {
  if(kind==='chrome'||kind==='android')return chromium.launch({channel:'chrome'})
  if(kind==='webkit'||kind==='iphone')return webkit.launch()
  if(kind==='brave')return chromium.launch({executablePath:process.env.BRAVE||braveDefault})
  if(kind!=='firefox')throw Error('Expected chrome, webkit, firefox, brave, android or iphone.')
  // Some macOS runners have no Firefox profile root. Create a temporary
  // home so nothing depends on an installed copy or a user's profiles.
  await mkdir(join(home,'Library/Application Support/Firefox/Profiles'),{recursive:true})
  await mkdir(join(home,'Downloads'))
  await mkdir(join(home,'Documents'))
  return firefox.launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home}})
}

async function checkCanvas(page) {
  const info=await page.evaluate(async()=>{
    await new Promise(requestAnimationFrame)
    const nav=document.querySelector('#switcher')
    await Promise.allSettled(nav.getAnimations({subtree:true}).map(a=>a.finished))
    const gl=document.querySelector('#preview').getContext('webgl2')
    const panel=document.querySelector('#panel')
    const size=document.querySelector('#surface').getBoundingClientRect()
    const blocked=[]
    for(const b of document.querySelectorAll('header button,nav button,#film,#file-menu,#minus,#zoom,#plus,#compare,#full')) {
      const rect=b.getBoundingClientRect()
      if(!rect.width||b.disabled)continue
      const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)
      if(!b.contains(hit))blocked.push(b.id)
    }
    return {size:[innerWidth,innerHeight],photo:[Math.round(size.width),Math.round(size.height)],
      blocked,overflow:Math.max(0,document.body.scrollWidth-innerWidth,panel.scrollWidth-panel.clientWidth),
      texture:gl.getParameter(gl.MAX_TEXTURE_SIZE),units:gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
      float:!!gl.getExtension('EXT_color_buffer_float'),space:gl.drawingBufferColorSpace||'srgb',
      lost:gl.isContextLost(),error:gl.getError(),coarse:matchMedia('(pointer:coarse)').matches}
  })
  assert.ok(info.photo.every(n=>n>100)&&info.overflow<=1&&!info.blocked.length,JSON.stringify(info))
  assert.ok(!info.lost&&!info.error,JSON.stringify(info))
  return info
}

async function stroke(page,kind) {
  if(mobile[kind])await page.evaluate(()=>{
    window.patchPointers=[]
    document.querySelector('#surface').addEventListener('pointerdown',e=>{
      if(e.isTrusted)window.patchPointers.push(e.pointerType)
    },{once:true})
  })
  const {x,y,width,height}=await page.locator('#surface').boundingBox()
  const points=Array.from({length:20},(_,i)=>({
    x:x+width*(.24+.024*i),y:y+height*(.21+.009*i+.02*Math.sin(i/4)),
  }))
  if(kind==='android') {
    const session=await page.context().newCDPSession(page)
    try {
      const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
      await touch('touchStart',[points[0]])
      for(const p of points.slice(1))await touch('touchMove',[p])
      await touch('touchEnd',[])
    } finally {await session.detach()}
  } else if(kind==='iphone') {
    // WebKit's public touch interface offers a tap. Exercise a second
    // freehand repair with the mouse after the touch-created spot.
    await page.touchscreen.tap(x+.8*width,y+.8*height)
    await page.locator('#repair-select').waitFor()
  }
  if(kind!=='android') {
    await page.mouse.move(points[0].x,points[0].y)
    await page.mouse.down()
    for(const p of points.slice(1))await page.mouse.move(p.x,p.y)
    await page.mouse.up()
  }
  const count=kind==='iphone'?2:1
  await page.locator('#repair-select option').nth(count).waitFor({state:'attached'})
  if(mobile[kind])assert.deepEqual(await page.evaluate(()=>window.patchPointers),['touch'])
  const repairs=()=>page.locator('#repair-select option').count()
  assert.equal(await repairs(),count+1)
  await page.locator('#undo').click()
  assert.equal(await repairs(),count===1?0:count)
  await page.locator('#redo').click()
  assert.equal(await repairs(),count+1)
}

function firstPixel(bytes) {
  // At the top-left corner every PNG filter predicts zero. Read the
  // actual sky color without depending on the encoder's file size.
  assert.ok([2,6].includes(bytes[25]))
  const chunks=[]
  for(let i=8;i<bytes.length;) {
    const n=bytes.readUInt32BE(i)
    if(bytes.toString('ascii',i+4,i+8)==='IDAT')chunks.push(bytes.subarray(i+8,i+8+n))
    i+=n+12
  }
  const row=inflateSync(Buffer.concat(chunks),{maxOutputLength:700*467*9})
  const step=bytes[24]/8
  return [row[1],row[1+step],row[1+2*step]]
}

async function exportPhoto(page,depth) {
  await page.locator('#export').click()
  await page.locator('#format').selectOption(depth===16?'png16':'png')
  const wide=depth===16&&await page.locator('#output-space').isVisible()
  if(wide)await page.locator('#output-space').selectOption('display-p3')
  await page.locator('#edge').selectOption('-1')
  await page.locator('#custom').fill('700')
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()])
  assert.equal(await download.failure(),null)
  assert.equal(download.suggestedFilename(),'Fitz Roy-Svelo.png')
  const bytes=await readFile(await download.path())
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a')
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20),bytes[24]],[700,467,depth])
  const [r,g,b]=firstPixel(bytes)
  assert.ok(b>g&&g>r&&b-r>32,'Expected blue sky over Fitz Roy, got '+[r,g,b])
  if(depth===16) {
    const image=await decodePng16(new Uint8Array(bytes))
    assert.equal(image.colorSpace,wide?'display-p3':'srgb')
    assert.ok(image.raw16.some((v,i)=>i%4!==3&&v%257!==0))
  }
  await download.delete()
  return {bytes:bytes.length,space:wide?'display-p3':'srgb'}
}

async function exercise(page,kind) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(25000)
  const click=selector=>mobile[kind]?page.locator(selector).tap():page.locator(selector).click()
  const checkMask=async(name,index)=>{
    await page.locator('.mask-row').nth(index-1).waitFor()
    const title=await page.locator('.mask-row').nth(index-1).locator('button').first().innerText()
    assert.equal(title.trim(),name+' '+index)
  }
  await page.goto(origin+'?sample=1')
  await page.locator('#fold-optics').waitFor()
  await page.locator('#busy').waitFor({state:'hidden'})
  const initial=await checkCanvas(page)
  if(mobile[kind])assert.ok(initial.coarse)
  console.log(kind,'preview',initial)
  const ev=page.getByLabel('Exposure value',{exact:true})
  await ev.fill('0.53')
  await ev.press('Enter')
  assert.equal(await ev.inputValue(),'+0.53')
  await click('#masks')
  await click('#new-sky')
  await checkMask('Sky',1)
  await click('#replace-sky')
  await click('button[data-sky=blue]')
  await click('#sky-flip')
  await click('#new-radial')
  await checkMask('Radial',2)
  await click('#edit')
  await click('#fold-optics')
  await click('#patch-tool')
  await stroke(page,kind)
  await page.locator('#zoom').selectOption('100')
  assert.equal(await page.locator('#zoom').inputValue(),'100')
  const png8=await exportPhoto(page,8)
  const png16=initial.float?await exportPhoto(page,16):null
  console.log(kind,'Fitz Roy, Sky, replace, radial, Patch, undo, redo, 100%, PNG bytes',{png8,png16})
  await page.reload()
  await page.locator('#busy').waitFor({state:'hidden'})
  await click('#masks')
  await checkMask('Sky',1)
  await checkMask('Radial',2)
  await click('#edit')
  if(!await page.locator('#patch-tool').isVisible())await click('#fold-optics')
  await page.locator('#repair-select').waitFor()
  await click('button.thumb:has(#thumb-demo-2)')
  await page.waitForFunction(()=>document.querySelector('#filename')?.innerText==='Manatí.jpg')
  await page.locator('#busy').waitFor({state:'hidden'})
  await click('#masks')
  await click('#more-scenery')
  await click('[data-select=water]')
  await checkMask('Water',1)
  await click('#edit')
  await page.locator('#files').setInputFiles(portrait)
  await page.waitForFunction(()=>document.querySelector('#filename')?.innerText==='portrait.jpg')
  await page.locator('#busy').waitFor({state:'hidden'})
  await click('#masks')
  for(const [i,part] of ['people','face','hair','skin','clothes'].entries()){
    await click('#new-portrait')
    await click('[data-select='+part+']')
    await checkMask(part[0].toUpperCase()+part.slice(1),i+1)
  }
  await click('#new-subject')
  await click('.masks-area')
  await checkMask('Subject',6)
  assert.equal(await page.locator('#new-sky').isDisabled(),true)
  await checkCanvas(page)
  console.log(kind,'restored edits, Water, import, six portrait masks')
  if(mobile[kind]) {
    const {width,height}=page.viewportSize()
    for(const [w,h] of [[height,width],[568,320],[932,430]]) {
      await page.setViewportSize({width:w,height:h})
      await click('#eye-5')
      await click('#eye-5')
      const {size,photo}=await checkCanvas(page)
      console.log(kind,'landscape',size,photo)
    }
    await click('#edit')
    await click('#file-menu')
    await click('#examples:has-text("Show samples")')
    await click('#thumb-demo-1')
    await page.waitForFunction(()=>document.querySelector('#filename')?.innerText==='Fitz Roy.jpg')
    await page.locator('#busy').waitFor({state:'hidden'})
    await checkCanvas(page)
  }
  assert.deepEqual(errors,[])
}

for(const kind of kinds) {
  const home=await mkdtemp(join(tmpdir(),'svelo-check-'))
  let browser,page
  try {
    browser=await launch(kind,home)
    console.log(kind,browser.version())
    const options=mobile[kind]?devices[mobile[kind]]:{viewport:{width:1440,height:900}}
    page=await browser.newPage({...options,acceptDownloads:true})
    await exercise(page,kind)
    console.log(kind,'PASS')
  } catch(error) {
    console.error(kind,'FAIL',error.message)
    if(page&&!page.isClosed())console.error(await page.locator('body').innerText({timeout:3000}).then(t=>t.slice(-500)).catch(()=>''))
    process.exitCode=1
  } finally {
    await browser?.close()
    await rm(home,{recursive:true,force:true})
  }
}
