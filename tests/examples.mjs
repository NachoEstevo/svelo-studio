// Optional end-to-end comparison. Run with the studio server up and a
// separate Playwright install. No project enters the user's own library.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {photos} from '../lib/examples/photos.js'
const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

async function pixels(url) {
  const img=await createImageBitmap(await (await fetch(url)).blob())
  const c=document.createElement('canvas')
  const w=c.width=img.width,h=c.height=img.height
  const ctx=c.getContext('2d')
  ctx.drawImage(img,0,0)
  img.close()
  const data=ctx.getImageData(0,0,w,h).data
  c.width=0
  return [w,h,...new Uint8Array(await crypto.subtle.digest('SHA-256',data))]
}

async function check(browser,kind) {
  const context=await browser.newContext({viewport:{width:1430,height:930},acceptDownloads:true})
  const errors=[]
  context.on('weberror',e=>errors.push(e.error().message))
  const gallery=await context.newPage(),studio=await context.newPage()
  await gallery.goto(base+'docs/examples/index.html')
  for(const [index,example] of photos.entries()){
    const loc=selector=>gallery.locator(selector)
    if(index)await loc('nav button').nth(index).click()
    await loc('#photo[aria-busy=false]').waitFor()
    await loc('#split').click()
    await gallery.keyboard.press('ArrowRight')
    assert.equal(await loc('h1').textContent(),example.title)
    assert.ok(Math.abs(51-Number(await loc('#split').inputValue()))<=1)
    const after=await gallery.evaluate(pixels,await loc('#after').getAttribute('src'))
    assert.notDeepEqual(await gallery.evaluate(pixels,await loc('#before').getAttribute('src')),after)
    const [project]=await Promise.all([gallery.waitForEvent('download'),loc('#download').click()])
    assert.equal(project.suggestedFilename(),'Svelo - '+example.name+'.svelo')
    const copy={name:project.suggestedFilename(),mimeType:'application/octet-stream'}
    copy.buffer=await readFile(await project.path())
    await project.delete()

    // Cancel the first review. A plain reload must not request the example
    // again. Check both entry points against the same output pixels.
    await studio.goto(await loc('.studio').evaluate(a=>a.href))
    const review=studio.locator('#project-restore')
    await review.waitFor()
    assert.equal(studio.url(),base)
    if(!index){
      await studio.locator('#close').click()
      await studio.reload()
      await studio.locator('#hist').waitFor()
      assert.equal(await review.count(),0)
      await studio.goto(base+'?example='+example.key)
    }
    for(const mode of ['link','file']){
      if(mode==='file')await studio.locator('#files').setInputFiles(copy)
      await review.click()
      await studio.waitForFunction(name=>document.querySelector('#filename').textContent===name&&
        !document.querySelector('#dialog').open&&document.querySelector('#busy').hidden,example.name+'.jpg')
      await studio.reload()
      await studio.locator('#hist').waitFor()
      await studio.locator('#export').click()
      await studio.locator('#format').selectOption('png')
      const [png]=await Promise.all([studio.waitForEvent('download'),studio.locator('#download').click()])
      const url=base+'tests/example-output.png'
      const pngPath=await png.path()
      await studio.route(url,route=>route.fulfill({path:pngPath,contentType:'image/png'}),{times:1})
      assert.deepEqual(await studio.evaluate(pixels,url),after,example.name+' via '+mode)
      await png.delete()
      console.log(kind,example.name,mode,after[0]+' × '+after[1],'all pixels match')
    }
  }
  assert.deepEqual(errors,[])
  await context.close()
}

for(const kind of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=kind==='chrome'?await chromium.launch({channel:kind}):await webkit.launch()
  try{await check(browser,kind)}
  finally{await browser.close()}
}
