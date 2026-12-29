// Exercise deletion and first autosave in isolated same-origin tabs.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function studio(context,temporary=false){
  const page=await context.newPage()
  page.setDefaultTimeout(12000)
  // Simulate only the photo database failing. The layer store remains writable.
  if(temporary)await page.addInitScript(()=>{
    const open=indexedDB.open.bind(indexedDB)
    indexedDB.open=(name,...args)=>{
      if(name==='luma-studio')throw new DOMException('Temporary library','InvalidStateError')
      return open(name,...args)
    }
  })
  await page.goto(base+'?sample=1')
  await page.waitForSelector('#hist')
  return page
}

async function review(page){
  await page.bringToFront()
  await page.click('#file-menu')
  await page.click('#remove')
  await page.waitForSelector('#confirm-remove')
}

async function edit(page,label,expected){
  await page.bringToFront()
  if(!await page.locator('#cp-text').count())await page.click('[data-cmd="text"]')
  await page.fill('#cp-text',label)
  await page.waitForFunction(value=>document.querySelector('#cp-status').textContent===value,expected)
}

async function blockedDownload(editor){
  const attempt=async selector=>{
    const [file]=await Promise.all([editor.waitForEvent('download'),editor.click(selector)])
    assert.ok(await file.failure())
  }
  await editor.click('[data-cmd="file"]')
  await attempt('#cp-save-project')
  await editor.click('[data-cmd="develop"]')
  await editor.waitForSelector('#cp-confirm-copy')
  assert.equal(await editor.innerText('#cp-keep-copy'),'Download again')
  await attempt('#cp-keep-copy')
  await editor.waitForSelector('#cp-confirm-copy')
  assert.equal(await editor.evaluate(()=>document.activeElement.id),'cp-keep-editing')
  await editor.click('#cp-keep-editing')
  assert.equal(await editor.inputValue('#cp-text'),'Only in memory')
  // A previous download cannot cover a later edit.
  await edit(editor,'A newer revision','Save a copy')
  await editor.click('[data-cmd="develop"]')
  await editor.waitForSelector('#cp-discard')
  assert.equal(await editor.locator('#cp-confirm-copy').count(),0)
  await editor.click('#cp-discard')
  await editor.waitForSelector('#compose',{state:'detached'})
}

async function verify(context,mode){
  const temporary=mode==='temporary'||mode==='blocked'
  const library=temporary?null:await studio(context)
  const editor=await studio(context,temporary)
  await editor.click('#compose-open')
  await editor.waitForSelector('.cp-layer')
  if(library)await review(library)
  if(mode==='conflict'){
    for(const label of ['First save','Changed after review']){
      await edit(editor,label,'Saved locally')
      await library.bringToFront()
      await library.click('#confirm-remove')
      await library.waitForSelector('#remove-error:not(:empty)')
      assert.match(await library.innerText('#remove-error'),/layers changed/)
      await library.click('#close')
      await review(library)
      assert.match(await library.innerText('#dialog'),/composition saved/)
    }
    await library.reload()
    await library.waitForSelector('.thumb .has-layers')
    await library.click('.thumb .has-layers')
    await library.waitForSelector('#cp-text')
    assert.equal(await library.inputValue('#cp-text'),'Changed after review')
    return
  }
  if(library){
    await library.click('#confirm-remove')
    await library.waitForFunction(()=>!document.getElementById('filename').textContent.includes('Fitz Roy'))
  }
  await edit(editor,'Only in memory','Save a copy')
  if(mode==='blocked')return blockedDownload(editor)
  await editor.click('[data-cmd="develop"]')
  await editor.waitForSelector('#cp-keep-copy')
  assert.match(await editor.innerText('#dialog'),/temporary or was removed/)
  const count=await editor.evaluate(async()=>[...(await (await import('/lib/compose/storage.js')).compositionIds())].length)
  assert.equal(count,0)
  const [file]=await Promise.all([editor.waitForEvent('download'),editor.click('#cp-keep-copy')])
  assert.match(file.suggestedFilename(),/\.svelo-compose$/)
  assert.equal(await file.failure(),null)
  await editor.click('#cp-confirm-copy')
  await editor.waitForSelector('#compose',{state:'detached'})
}

for(const kind of ['chrome','webkit']){
  const browser=await (kind==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch())
  try{
    for(const mode of ['conflict','removed','temporary','blocked']){
      const context=await browser.newContext({acceptDownloads:mode!=='blocked'})
      try{
        await verify(context,mode)
        console.log('PASS',kind,mode,'composition and library checks')
      }finally{await context.close()}
    }
  }finally{await browser.close()}
}
