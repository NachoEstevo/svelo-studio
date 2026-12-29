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
  await page.goto(origin+'/?sample=1')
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
  assert.equal(await loc('.thumb').count(),1)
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
  assert.equal(await loc('.thumb').count(),3)
  assert.match(await loc('.thumb[title="A.jpg"]').innerText(),/4/)
  await click('#library')
  await click('#library-folder')
  await click('#folder-rescan')
  await loc('#folder-status').filter({hasText:'No new photos'}).waitFor()
  assert.equal(await loc('#folder-import').innerText(),'Open album')
  await click('#folder-import')
  await click('#library')
  assert.equal(await loc('#library-album option:checked').innerText(),'Trip & night · 3')
  assert.equal(await loc('.library-tile').count(),3)
  await click('#library-folder')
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
  await loc('.thumb[title="A.jpg"]').waitFor()
  assert.equal(await loc('.thumb').count(),3)
  await page.evaluate(()=>{window.showDirectoryPicker=undefined})
  await click('#library')
  assert.equal(await loc('#library-album option:checked').innerText(),'Trip & night · 3')
  const trip=await loc('#library-album').inputValue()
  assert.ok(await loc('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert.ok(await loc('.library-tools').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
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
  assert.equal(await loc('.thumb').count(),4)
  await click('#library')
  await loc("#library-album").waitFor()
  assert.equal(await loc('#library-album').inputValue(),'mine')
  await loc('#library-album').selectOption(trip)
  await loc('.thumb.current[title="A.jpg"]').waitFor()
  assert.equal(await loc('.thumb').count(),3)
  assert.equal(await loc('.library-tile').count(),3)
  await loc('#library-album').selectOption('mine')
  assert.equal(await loc('.library-tile').count(),4)
  assert.equal(await loc('.thumb').count(),4)

  // C.dng is the final album member in import order. Its next neighbor in
  // the whole library is 5-small.jpg, which belongs outside this album.
  await loc('#library-album').selectOption(trip)
  await click('.library-open[title="C.dng"]')
  await loc('.thumb.current[title="C.dng"]').waitFor()
  for(const remaining of [2,1,0]){
    const before=await loc('.thumb.current').getAttribute('title')
    await click('#file-menu')
    await click('#remove')
    await click('#confirm-remove')
    await loc('.thumb[title="'+before+'"]').waitFor({state:'detached'})
    assert.equal(await loc('.thumb.current').count(),1,'The open photo should remain in the filmstrip')
    const current=await loc('.thumb.current').getAttribute('title')
    assert.equal(await loc('#filename').textContent(),current)
    assert.equal(await loc('.thumb').count(),remaining||1)
    if(remaining){
      assert.equal(await loc('#album span').textContent(),'Trip & night')
      assert.equal(await loc('.thumb[title="5-small.jpg"]').count(),0)
    }else{
      assert.ok(await loc('#album').isHidden())
      assert.equal(current,'5-small.jpg')
    }
  }
  await page.reload()
  await loc('.thumb.current[title="5-small.jpg"]').waitFor()
  assert.equal(await loc('.thumb').count(),1)
  assert.ok(await loc('#album').isHidden())
  assert.deepEqual(errors,[])
}

async function firstRun(page,name) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  await page.goto(origin)
  await loc('#open-folder').waitFor()
  assert.equal(await loc('.thumb').count(),0)
  await page.evaluate(()=>{
    window.showDirectoryPicker=async()=>({kind:'directory',name:'Broken',async *values(){
      yield {name:'broken.jpg',kind:'file',getFile:async()=>new File(['bad'],'broken.jpg')}
    }})
  })
  await click('#open-folder')
  await click('#folder-import')
  await loc('#toast').waitFor()
  assert.equal(await loc('.thumb').count(),0)
  assert.ok(await loc('#open-folder').isVisible())
  await page.evaluate(fixture,name)
  await click('#open-folder')
  await click('#folder-choose')
  await loc('#folder-review').waitFor()
  await click('#folder-cancel')
  await loc('#folder-dialog').waitFor({state:'detached'})
  assert.ok(await loc('#open-folder').isVisible())
  await click('#open-folder')
  await click('#folder-rescan')
  await click('#folder-import')
  await loc('.thumb').nth(1).waitFor()
  assert.equal(await loc('.thumb').count(),2)
  assert.equal(await loc('#album span').innerText(),'Trip & night')
  assert.equal(await loc('#launch').count(),0)
  assert.ok(!await page.evaluate(()=>localStorage.getItem('svelo-albums').includes('Roll 02')))
  await click('#album')
  await loc('#library-album').waitFor()
  assert.equal(await loc('.library-tile').count(),2)
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'-library-'+name+'.png'})
  await click('#library-folder')
  await page.evaluate(()=>{
    window.showDirectoryPicker=async()=>({kind:'directory',name:'Second',async *values(){
      const data=await (await fetch('/assets/photos/2-small.jpg')).blob()
      yield {kind:'file',name:'alias.jpg',getFile:async()=>new File([data],'alias.jpg')}
    }})
  })
  await click('#folder-choose')
  await loc('#folder-status').filter({hasText:'No new photos'}).waitFor()
  await click('#folder-import')
  await loc('#album span').filter({hasText:'Second'}).waitFor()
  assert.equal(await loc('.thumb').count(),1)
  await page.reload()
  await loc('#album span').filter({hasText:'Second'}).waitFor()
  await click('#album')
  await loc('#library-album').selectOption({label:'Trip & night · 2'})
  assert.equal(await loc('.thumb').count(),2)
  assert.equal(await loc('.library-tile').count(),2)
  assert.deepEqual(errors,[])
}

for (const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']) {
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try {
    const viewport=name==='chrome'?{width:1400,height:920}:{width:360,height:640}
    await firstRun(await browser.newPage({viewport}),name)
    await exercise(await browser.newPage({viewport}),name)
    console.log(name,browser.version(),'folder review, read-only access, rescan, reload and fallback passed')
  } finally {await browser.close()}
}
