// Exercise the real dialogs and portable format on a disposable page.
// No installed Svelo data or host filesystem permissions are required.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||4173)
const markup=`<!doctype html><html lang="en"><meta charset="utf-8">
  <link rel="stylesheet" href="/ui/studio.css">
  <link rel="stylesheet" href="/ui/overlay.css">
  <link rel="stylesheet" href="/ui/compose/project.css">
  <input id="cp-archive" type="file" hidden><dialog id="dialog"></dialog><div id="toast" hidden></div>`

async function setup(){
  const {createDocument,createLayer,addLayer,createHistory,activeLayer}=await import('/lib/compose/document.js')
  const ui=await import('/ui/compose/project.js')
  const asset=await (await fetch('/assets/photos/1-small.jpg')).blob()
  const image=createLayer('image',{asset,width:300,height:200})
  const doc=addLayer(createDocument(image),createLayer('text',{text:'A\nB',x:100,y:140}))
  const history=createHistory(doc)
  const s={
    history,storage:{doc},saver:{dirty:false},ctx:{photo:{name:'Andes.jpg'}},
    board:{fit(){s.fitted=true}},
    get doc(){return history.current},
    get layer(){return activeLayer(history.current)},
    change:(next,name)=>history.commit(next,name),
    async load(next,name,signal){signal.throwIfAborted();history.commit(next,name)},
    async run(label,run){
      try{await run(new AbortController().signal,progress=>s.progress=progress)}
      catch(error){s.error=error.message}
    },
    command(id){s.lastCommand=id},
  }
  document.querySelector('#cp-archive').onchange=e=>{
    ui.openProject(s,e.target.files[0])
    e.target.value=''
  }
  window.project={ui,s}
}

async function exercise(page){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.goto(base+'/credits/')
  await page.setContent(markup)
  await page.evaluate(setup)
  const open=()=>page.evaluate(()=>project.ui.projectDialog(project.s))
  const modal=page.locator('#dialog')
  const click=id=>page.locator('#'+id).click()
  const fit=async()=>assert.equal(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth),true)
  const layer=()=>page.evaluate(()=>project.s.layer.name)

  await open()
  await fit()
  await click('cp-from-develop')
  assert.equal(await page.evaluate(()=>project.s.lastCommand),'developed')
  await page.evaluate(()=>project.ui.renameDialog(project.s))
  const name='"><img id="x" onerror="alert(1)">'
  await page.fill('#cp-rename','  ')
  await page.press('#cp-rename','Enter')
  assert.equal(await modal.isVisible(),true)
  await page.fill('#cp-rename',name)
  await page.press('#cp-rename','Enter')
  assert.equal(await layer(),name)
  await page.evaluate(()=>project.ui.renameDialog(project.s))
  assert.equal(await page.inputValue('#cp-rename'),name)
  assert.equal(await modal.locator('img').count(),0)
  await click('close')

  await open()
  await click('cp-change-size')
  assert.equal(await page.isDisabled('#cp-apply-size'),true)
  await page.selectOption('#cp-preset','1')
  assert.equal(await page.inputValue('#cp-width'),'1080')
  assert.equal(await page.inputValue('#cp-height'),'1350')
  await click('cp-swap')
  assert.equal(await page.inputValue('#cp-width'),'1350')
  await page.fill('#cp-height','11000')
  await page.fill('#cp-width','11000')
  assert.equal(await page.isDisabled('#cp-apply-size'),true)
  await page.fill('#cp-width','640')
  await page.fill('#cp-height','480')
  await page.locator('[data-anchor="7"]').click()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('[data-anchor="8"]').getAttribute('aria-checked'),'true')
  assert.equal(await page.locator('#cp-canvas-preview rect').count(),2)
  await click('cp-apply-size')
  assert.deepEqual(await page.evaluate(()=>{
    const {doc,layer,fitted}=project.s
    return [doc.width,doc.height,layer.x,layer.y,fitted]
  }),[640,480,440,420,true])

  await open()
  const [item]=await Promise.all([page.waitForEvent('download'),click('cp-save-project')])
  assert.equal(item.suggestedFilename(),'Andes.svelo-compose')
  const buffer=await readFile(await item.path())
  assert.equal(await page.evaluate(()=>project.s.downloadAttempt===project.s.doc),true)
  await page.evaluate(()=>project.s.history.undo())
  const choose=async bytes=>{
    await open()
    const [dialog]=await Promise.all([page.waitForEvent('filechooser'),click('cp-open-project')])
    await dialog.setFiles({name:'<img src=x>.svelo-compose',mimeType:'application/octet-stream',buffer:bytes})
    await page.locator('#cp-replace').waitFor()
    assert.equal(await modal.locator('img').count(),0)
  }
  await choose(buffer)
  await click('cp-keep')
  assert.equal(await page.evaluate(()=>project.s.doc.width),300)
  await choose(buffer.subarray(0,-1))
  await click('cp-replace')
  await page.waitForFunction(()=>!!project.s.error)
  assert.equal(await page.evaluate(()=>project.s.doc.width),300)
  await choose(buffer)
  await click('cp-replace')
  await page.waitForFunction(()=>project.s.doc.width===640)
  assert.equal(await layer(),name)
  assert.equal(await page.evaluate(()=>project.s.history.undo().width),300)
  assert.equal(await page.evaluate(()=>project.s.history.redo().width),640)

  await page.setViewportSize({width:320,height:568})
  await open()
  await fit()
  await click('cp-change-size')
  await fit()
  await page.fill('#cp-width','16384')
  await page.fill('#cp-height','6000')
  await fit()
  await click('close')
  await open()
  await click('cp-start-over')
  await fit()
  await page.fill('#cp-width','11000')
  await page.fill('#cp-height','11000')
  assert.equal(await page.isDisabled('#cp-apply-size'),true)
  await page.check('#cp-develop')
  assert.equal(await page.isVisible('#cp-width'),false)
  assert.equal(await page.isDisabled('#cp-apply-size'),false)
  await click('cp-cancel-start')
  assert.equal(await page.evaluate(()=>project.s.doc.width),640)
  assert.deepEqual(errors,[])
}

async function restart(page,command,ready,saved){
  const start=async()=>{
    await command(page,'file')
    await page.click('#cp-start-over')
  }
  const confirm=async()=>{
    await page.click('#cp-apply-size')
    await ready(page)
    await saved(page)
  }
  const read=()=>page.evaluate(async()=>{
    const {openComposition,compositionIds}=await import('/lib/compose/document.js')
    const [id]=await compositionIds(),store=await openComposition(id)
    const {width,height,layers}=store.doc
    const layer=layers[0]
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    const ctx=canvas.getContext('2d')
    const src=await createImageBitmap(layer.asset)
    ctx.drawImage(src,0,0,1,1)
    src.close()
    await store.close()
    return [width,height,layers.length,!!layer.paint,ctx.getImageData(0,0,1,1).data[3]]
  })
  await start()
  await page.selectOption('#cp-preset','0')
  assert.equal(await page.inputValue('#cp-height'),'1080')
  await page.fill('#cp-width','640')
  await page.fill('#cp-height','480')
  const [backup]=await Promise.all([page.waitForEvent('download'),page.click('#cp-save-first')])
  assert.match(backup.suggestedFilename(),/\.svelo-compose$/)
  await page.locator('#cp-apply-size').waitFor()
  assert.equal(await page.inputValue('#cp-width'),'640')
  await confirm()
  assert.deepEqual(await read(),[640,480,1,true,0])
  assert.equal(await page.isVisible('[data-pref="paintColor"]'),true)
  await command(page,'undo')
  await ready(page)
  assert.equal(await page.inputValue('#cp-text'),'Dolomiti')
  await command(page,'redo')
  await ready(page)
  await start()
  await page.check('#cp-develop')
  await confirm()
  const [w,h,count,paint,alpha]=await read()
  assert.ok(w>640&&h>480&&count===1&&!paint&&alpha===255)
  await command(page,'undo')
  await ready(page)
  await saved(page)
  assert.deepEqual(await read(),[640,480,1,true,0])
  await command(page,'undo')
  await ready(page)
  assert.equal(await page.inputValue('#cp-text'),'Dolomiti')
}

async function inWorkspace(browser){
  const context=await browser.newContext()
  const errors=[]
  const command=(page,id)=>page.locator('[data-cmd="'+id+'"]').first().click()
  const status=(page,label)=>page.waitForFunction(text=>document.querySelector('#cp-status')?.textContent===text,label)
  const ready=page=>page.waitForSelector('#cp-busy',{state:'hidden'})
  const leave=async page=>{
    await command(page,'develop')
    await page.waitForSelector('#compose',{state:'detached'})
  }
  async function open(){
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
    await page.goto(base+'?sample=1')
    await page.waitForFunction(()=>document.querySelector('#filename')?.textContent&&document.querySelector('#busy')?.hidden)
    await page.click('#compose-open')
    await page.waitForSelector('#cp-board')
    await ready(page)
    return page
  }
  try{
    const first=await open()
    await command(first,'text')
    await first.fill('#cp-text','Lago Maggiore')
    await command(first,'file')
    await first.click('#cp-change-size')
    await first.selectOption('#cp-preset','2')
    await first.click('#cp-apply-size')
    await status(first,'Saved locally')
    await leave(first)
    await first.close()
    const main=await open()
    assert.equal(await main.inputValue('#cp-text'),'Lago Maggiore')
    await main.waitForFunction(()=>document.querySelector('#cp-size').textContent==='1080 × 1920')
    const peer=await open()
    await main.bringToFront()
    await main.fill('#cp-text','Dolomiti')
    await status(main,'Saved locally')
    await peer.bringToFront()
    await peer.fill('#cp-text','Sierra')
    await status(peer,'Save a copy')
    assert.match(await peer.getAttribute('#cp-status','title'),/another tab/)
    await command(peer,'develop')
    const [file]=await Promise.all([peer.waitForEvent('download'),peer.click('#cp-keep-copy')])
    const buffer=await readFile(await file.path())
    await peer.click('#cp-confirm-copy')
    await peer.waitForSelector('#compose',{state:'detached'})
    await peer.close()
    await main.bringToFront()
    assert.equal(await main.inputValue('#cp-text'),'Dolomiti')
    await main.setInputFiles('#cp-archive',{name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer})
    await main.click('#cp-replace')
    await ready(main)
    assert.equal(await main.inputValue('#cp-text'),'Sierra')
    await command(main,'undo')
    await ready(main)
    assert.equal(await main.inputValue('#cp-text'),'Dolomiti')
    await restart(main,command,ready,p=>status(p,'Saved locally'))
    await leave(main)
    await main.locator('.has-layers').first().waitFor()
    await main.dispatchEvent('#project','click')
    assert.match(await main.textContent('#project-layers'),/second file.*Save composition/)
    await main.click('#recovery-point summary')
    await main.waitForFunction(()=>document.querySelector('#recovery-date').textContent.includes('Save layers separately'))
    await main.click('#project-library')
    await main.check('#library-all')
    await main.click('#library-shoot')
    assert.match(await main.textContent('#shoot-layers'),/1 photo has layers.*Save composition/)
    await main.setViewportSize({width:360,height:640})
    assert.ok(await main.locator('#library-confirm').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await main.click('#shoot-cancel')
    assert.deepEqual(errors,[])
  }finally{await context.close()}
}

for(const kind of ['chrome','webkit']){
  const browser=kind==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    await exercise(page)
    console.log('PASS',kind,'project, rename, anchors, mobile, download, confirmation, import and undo')
    await inWorkspace(browser)
    console.log('PASS',kind,'workspace reload, tab conflict, backup, start over, recovery and undo')
  }finally{await browser.close()}
}
