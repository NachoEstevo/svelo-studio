// Optional browser checks. Each browser gets a disposable, isolated library.
// The system dialog is stubbed. Chromium backs it with a real origin-private folder.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {copyFile,mkdir,mkdtemp,rm} from 'node:fs/promises'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const asset=n=>fileURLToPath(new URL('../assets/photos/'+n+'-small.jpg',import.meta.url))

async function fixture(name) {
  // WebKit does not expose origin-private storage in disposable sessions.
  const memoryFolder=name=>{
    const children=[]
    return {name,kind:'directory',async *values(){yield* children},
      getDirectoryHandle(name) {
        const sub=memoryFolder(name)
        children.push(sub)
        return sub
      },
      add(file) {children.push({name:file.name,kind:'file',getFile:async()=>file})}}
  }
  const root=name==='chrome'?await navigator.storage.getDirectory():memoryFolder('Root')
  const trip=await root.getDirectoryHandle('Trip & night',{create:true})
  const sub=await trip.getDirectoryHandle('Roll 02',{create:true})
  async function write(dir,name,i) {
    const data=i?await (await fetch('/assets/photos/'+i+'-small.jpg')).blob():
      (await import('/tests/profile-fixture.js')).dualDngFixture()
    if (dir.add) return dir.add(new File([data],name))
    const handle=await dir.getFileHandle(name,{create:true})
    const stream=await handle.createWritable()
    await stream.write(data)
    await stream.close()
  }
  await write(sub,'B.jpg',1)
  await write(trip,'A.jpg',2)
  await write(trip,'ignored.txt',2)
  await write(trip,'copy.jpg',1)
  window.log=[]
  window.access='granted'
  window.showDirectoryPicker=async options=>{
    window.log.push(['picker',options.mode,navigator.userActivation?.isActive])
    return {name:trip.name,kind:'directory',values:()=>trip.values(),requestPermission:async options=>{
      window.log.push(['rescan',options.mode,navigator.userActivation?.isActive])
      return window.access
    }}
  }
  window.addPhoto=()=>write(sub,'C.dng')
}

async function exercise(page,name) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  async function fits() {
    for (const selector of ['#dialog','#folder-dialog']) {
      assert.ok(await loc(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' overflowed')
    }
  }
  await page.goto(origin)
  await loc('#hist').waitFor()
  await page.evaluate(fixture,name)
  await click('#library')
  await loc('#library-folder').evaluate(el=>el.click())
  assert.deepEqual(await page.evaluate(()=>window.log),[])
  await click('#library-folder')
  await loc('#folder-review').waitFor()
  await fits()
  assert.deepEqual(await page.evaluate(()=>window.log),[['picker','read',true]])
  assert.match(await loc('#folder-status').innerText(),/2 new · 1 duplicate · 1 skipped/)
  assert.equal(await loc('#folder-name').innerText(),'Trip & night')
  if (process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-'+name+'.png'})
  await click('#folder-all')
  assert.ok(await loc('#folder-import').isDisabled())
  await loc('#folder-list input').first().check()
  await click('#folder-import')
  await loc('.thumb[title="A.jpg"]').waitFor()
  assert.equal(await loc('.thumb').count(),9)
  await page.keyboard.press('4')
  await page.evaluate(()=>window.addPhoto())
  await click('#library')
  await click('#library-folder')
  assert.ok(await loc('#folder-review').isHidden())
  await loc('#folder-rescan').evaluate(el=>el.click())
  assert.equal(await page.evaluate(()=>window.log.length),1)
  await page.evaluate(()=>{window.access='denied'})
  await click('#folder-rescan')
  await loc('#folder-error').waitFor()
  assert.match(await loc('#folder-error').innerText(),/denied/)
  await page.evaluate(()=>{window.access='granted'})
  await loc('#folder-rescan').press('Enter')
  await loc('#folder-review').waitFor()
  assert.deepEqual(await page.evaluate(()=>window.log.slice(1)),[['rescan','read',true],['rescan','read',true]])
  assert.match(await loc('#folder-status').innerText(),/2 new · 1 in library/)
  await click('#folder-import')
  await loc('.thumb[title="C.dng"]').waitFor()
  assert.equal(await loc('.thumb').count(),11)
  assert.match(await loc('.thumb[title="A.jpg"]').innerText(),/4/)
  await click('#library')
  await click('#library-folder')
  await click('#folder-rescan')
  await loc('#folder-status').filter({hasText:'No new photos'}).waitFor()
  assert.ok(await loc('#folder-import').isDisabled())
  await click('#folder-forget')
  await loc('#folder-dialog').waitFor({state:'detached'})
  await page.evaluate(()=>{
    window.showDirectoryPicker=async()=>({kind:'directory',name:'Large roll',async *values() {
      for (let i=1;i<=81;i++) {
        const name='Shot <'+i+'>.jpg'
        yield {name,kind:'file',getFile:async()=>new File([new Uint8Array(i)],name)}
      }
    }})
  })
  await click('#library-folder')
  await click('#folder-all')
  await click('#folder-next')
  assert.equal(await loc('#folder-list strong').innerText(),'Shot <81>.jpg')
  await loc('#folder-list input').check()
  await click('#folder-prev')
  assert.equal(await loc('#folder-import').innerText(),'Import 1 photo')
  await page.keyboard.press('Escape')
  await loc('#folder-dialog').waitFor({state:'detached'})
  await click('#close')

  // Compare against saved library records after the tab relinquishes its handle.
  await page.reload()
  await loc('#hist').waitFor()
  await page.evaluate(()=>{window.showDirectoryPicker=undefined})
  await click('#library')
  if (name==='chrome') {
    const path=await mkdtemp(join(tmpdir(),'svelo-picker-'))
    try {
      await mkdir(join(path,'new'))
      await copyFile(asset(2),join(path,'renamed.jpg'))
      await copyFile(asset(4),join(path,'new','Next.jpg'))
      const chooser=page.waitForEvent('filechooser')
      await click('#library-folder')
      await (await chooser).setFiles(path)
      await loc('#folder-review').waitFor()
      assert.match(await loc('#folder-status').innerText(),/1 new · 1 in library/)
      assert.match(await loc('#folder-list').innerText(),/new\//)
      await click('#folder-cancel')
      await loc('#folder-dialog').waitFor({state:'detached'})
    } finally { await rm(path,{recursive:true,force:true}) }
  }
  await page.evaluate(()=>{delete HTMLInputElement.prototype.webkitdirectory})
  const chooser=page.waitForEvent('filechooser')
  await click('#library-folder')
  await (await chooser).setFiles([asset(1),asset(5)])
  await loc('#folder-review').waitFor()
  assert.ok(await loc('#folder-choose').isHidden())
  assert.match(await loc('#folder-help').innerText(),/unavailable/)
  assert.match(await loc('#folder-status').innerText(),/1 new · 1 in library/)
  await fits()
  await click('#folder-import')
  await loc('.thumb[title="5-small.jpg"]').waitFor()
  assert.equal(await loc('.thumb').count(),12)
  assert.deepEqual(errors,[])
}

for (const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']) {
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try {
    const viewport=name==='chrome'?{width:1400,height:920}:{width:360,height:640}
    await exercise(await browser.newPage({viewport}),name)
    console.log(name,browser.version(),'folder review, read-only access, rescan, reload and fallback passed')
  } finally {await browser.close()}
}
