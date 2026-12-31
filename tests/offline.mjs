// Optional integration test. Use a disposable origin and close its real socket
// for the offline pass so even worker subrequests cannot reach the server.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {appendFile,copyFile,mkdir,mkdtemp,readFile,rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {dirname,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {offlineAssets,workerSource} from '../scripts/offline.mjs'
import {dngFixture} from './raw-fixture.js'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const root=fileURLToPath(new URL(process.argv.includes('--dist')?'../dist/':'../',import.meta.url))
const paths=Object.keys(await offlineAssets(root))
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.txt':'text/plain',
  '.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.jpg':'image/jpeg','.png':'image/png'}
const file=path=>path.endsWith('/')?path+'index.html':path
const temporary=await mkdtemp(join(tmpdir(),'svelo-offline-'))

async function snapshot() {
  const data=new Map()
  for(const path of paths){
    const target=join(temporary,file(path))
    await mkdir(dirname(target),{recursive:true})
    await copyFile(join(root,file(path)),target)
    data.set(path,await readFile(target))
  }
  data.set('/sw.js',process.argv.includes('--dist')?await readFile(join(root,'sw.js')):await workerSource(temporary))
  return data
}

async function exercise(browser) {
  const data=await snapshot()
  let invalid=true,wrongType=false
  const requests=[]
  const server=createServer((request,response)=>{
    const path=new URL(request.url,'http://localhost').pathname
    requests.push(path)
    let bytes=data.get(path)
    const type=wrongType&&path==='/'?'text/plain':mime[extname(file(path))]||'application/octet-stream'
    if(path==='/private.jpg')bytes=data.get('/assets/photos/1-small.jpg')
    if(invalid&&path==='/assets/subject/sky.tflite'){
      bytes=Buffer.from(bytes)
      bytes[0]^=1
    }
    response.writeHead(bytes?200:404,{'Content-Type':type,'Cache-Control':'no-cache'})
    response.end(bytes)
  })
  async function listen(port=0) {
    server.listen(port,'127.0.0.1')
    await once(server,'listening')
    return server.address().port
  }
  async function stop() {
    if(!server.listening)return
    const finished=once(server,'close')
    server.close()
    server.closeAllConnections()
    await finished
  }
  const port=await listen()
  const base='http://127.0.0.1:'+port
  const context=await browser.newContext({viewport:{width:1400,height:920}})
  const errors=[]
  context.on('weberror',error=>errors.push(error.error().message))
  let page=await context.newPage()
  async function settings() {
    await page.waitForFunction(()=>document.querySelector('#settings')?.onclick)
    await page.locator('#settings').click()
  }
  const phase=state=>page.locator(`svelo-install[data-phase="${state}"]`).waitFor()
  const save=()=>page.locator('svelo-install [data-save]').click()
  const keys=()=>page.evaluate(()=>caches.keys())
  try{
    await page.goto(base)
    await page.locator('#explore').click()
    await settings()
    await phase('idle')
    assert.equal(await page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration('/'))),false)
    await page.evaluate(async()=>{await caches.open('unrelated')})
    await save()
    await phase('error')
    assert.deepEqual(await keys(),['unrelated'],'a corrupt model must cancel the install')
    invalid=false
    await save()
    await phase('ready')
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
    const initial=(await keys()).find(key=>key!=='unrelated')
    const stored=await page.evaluate(async name=>{
      await fetch('/private.jpg')
      await fetch('/assets/photos/1.jpg?private=test')
      const cache=await caches.open(name)
      return (await cache.keys()).map(entry=>new URL(entry.url).pathname+new URL(entry.url).search)
    },initial)
    assert.deepEqual(stored.sort(),paths.slice().sort())

    await page.evaluate(async name=>{await (await caches.open(name)).delete('/assets/subject/sky.tflite')},initial)
    await page.locator('#close').click()
    await settings()
    await phase('error')
    await save()
    await phase('ready')

    await stop()
    await page.goto(base+'/index.html?source=test')
    await settings()
    await phase('ready')
    assert.equal(await page.evaluate(()=>fetch('/LICENSE.txt').then(r=>r.text())),data.get('/LICENSE.txt').toString())
    const result=await page.evaluate(async encoded=>{
      const {autoMask}=await import('/lib/subject.js')
      const photo=new Image()
      photo.src='/assets/photos/1.jpg'
      await photo.decode()
      const mask=await autoMask(photo,'sky')
      const {decodeRaw}=await import('/lib/raw.js')
      const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
      const frame=await decodeRaw(new File([bytes],'sample.dng'))
      return [mask.startsWith('data:image/png'),frame.naturalWidth,frame.naturalHeight]
    },Buffer.from(dngFixture()).toString('base64'))
    assert.deepEqual(result,[true,1024,128])
    const help=await context.newPage()
    await help.goto(base+'/?example=compose')
    await help.locator('#cp-demo').click()
    await help.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===3)
    assert.equal(await help.locator('#cp-text').inputValue(),'PATAGONIA')
    await help.locator('.cp-layer').last().locator('.cp-pick').click()
    await help.locator('.cp-rail [data-cmd=retouch]').click()
    await help.locator('[data-pref=patchSize]').waitFor()
    await help.locator('#cp-canvas').click()
    await help.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===4)
    assert.equal(await help.locator('.cp-layer .cp-pick span').filter({hasText:/^Patch$/}).count(),1)
    // The guided stroke loads the Blood engine inside the retouch worker.
    await help.locator('[data-cmd=patch-wire]').click()
    const box=await help.locator('#cp-canvas').boundingBox()
    await help.mouse.move(box.x+.3*box.width,box.y+.6*box.height)
    await help.mouse.down()
    await help.mouse.move(box.x+.7*box.width,box.y+.6*box.height,{steps:4})
    await help.mouse.up()
    await help.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===5)
    await help.locator('#compose [data-cmd=undo]').first().click()
    await help.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===4)
    // The separate removal worker and its dependencies must also run with
    // the server shut down. Cancel should keep the previous Patch intact.
    await help.locator('[data-cmd=patch-remove]').click()
    await help.locator('[data-cmd=remove-add]').click()
    await help.locator('[data-pref=removeSize]').fill('24')
    await help.locator('#cp-canvas').click({position:{x:130,y:100}})
    await help.locator('[data-cmd=remove-preview]').click()
    await help.locator('[data-cmd=remove-apply]').waitFor()
    await help.locator('[data-cmd=remove-generate]').click()
    await help.locator('[data-cmd=remove-generate][aria-pressed=true]').waitFor()
    assert.equal(await help.locator('.cp-layer').count(),4)
    await help.locator('[data-cmd=remove-cancel]').click()
    await help.locator('[data-cmd=patch-remove]').waitFor()
    assert.equal(await help.locator('.cp-layer').count(),4)
    assert.equal(await help.locator('.cp-layer .cp-pick span').filter({hasText:/^Patch$/}).count(),1)
    await help.locator('[data-cmd="develop"]').click()
    await help.locator('#compose').waitFor({state:'detached'})
    await help.goto(base+'/docs/examples/index.html')
    assert.equal(await help.locator('script[src="gallery.js"]').count(),1)
    // Wait for the actual offline edit before navigating away. WebKit
    // otherwise aborts the in-flight photo fetch on page dismissal.
    await help.locator('#photo[aria-busy="false"]').waitFor()
    assert.ok(await help.locator('#after').evaluate(image=>image.naturalWidth>0))
    await help.goto(base+'/guide/')
    assert.equal(await help.locator('a').innerText(),'Open the offline editor')
    await help.close()

    await appendFile(join(temporary,'index.html'),'\n<!-- next release -->')
    data.set('/',await readFile(join(temporary,'index.html')))
    data.set('/sw.js',await workerSource(temporary))
    requests.length=0
    await listen(port)
    wrongType=true
    const failed=await page.evaluate(async()=>{
      window.editing=true
      const registration=await navigator.serviceWorker.getRegistration('/')
      const result=new Promise(resolve=>registration.addEventListener('updatefound',()=>{
        const candidate=registration.installing
        candidate.addEventListener('statechange',()=>{
          if(['redundant','installed'].includes(candidate.state))resolve(candidate.state)
        })
      },{once:true}))
      await registration.update()
      return result
    })
    assert.equal(failed,'redundant')
    await phase('ready')
    assert.deepEqual(await keys(),['unrelated',initial],'failed updates must leave the current release intact')
    wrongType=false
    await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration('/')).update()})
    await phase('update')
    assert.equal(await page.evaluate(()=>window.editing),true)
    assert.ok((await keys()).includes(initial))
    assert.equal(requests.some(path=>path.endsWith('.tflite')),false,'unchanged models should be reused')
    await page.close()
    page=await context.newPage()
    await page.goto(base)
    await settings()
    await phase('ready')
    const final=await keys()
    assert.equal(final.length,2)
    assert.ok(final.includes('unrelated')&&!final.includes(initial))
    assert.match(await page.evaluate(()=>fetch('/').then(response=>response.text())),/next release/)
    assert.deepEqual(errors,[])
  }finally{
    await context.close()
    await stop()
  }
}

try{
  for(const name of ['chrome','webkit']){
    const browser=await (name==='chrome'?chromium.launch({channel:name}):webkit.launch())
    try{
      await exercise(browser)
      console.log('PASS',name,browser.version(),paths.length,'files, integrity, repair, offline RAW, sky mask, Compose Patch and Remove, examples, fallback and staged update')
    }finally{await browser.close()}
  }
}finally{await rm(temporary,{recursive:true,force:true})}
