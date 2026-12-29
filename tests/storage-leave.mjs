// Optional browser check. Each run gets a fresh, disposable studio library.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

// Queue a real transaction ahead of the editor's write. Keep it alive with
// one outstanding key read so no library data or acknowledgement is mocked.
async function setup() {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('luma-studio')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  const locks=[]
  window.hold=store=>{
    const table=db.transaction(store,'readwrite').objectStore(store)
    const lock={held:true,started:false}
    locks.push(lock)
    function read(){
      table.getKey('unused').onsuccess=()=>{
        lock.started=true
        if(lock.held)read()
      }
    }
    read()
  }
  window.release=i=>{locks[i].held=false}
  window.started=i=>locks[i].started
  const put=IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put=function(...args){
    if(this.name==='thumbs')window.thumbnail=true
    if(this.name==='photos')window.lastPhoto=args[0].id
    if(this.name==='photos'&&window.rejectNext){
      window.rejectNext=false
      throw new DOMException('Simulated storage limit','QuotaExceededError')
    }
    return put.apply(this,args)
  }
}

async function exercise(page) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  const warning=loc('#storage-warning')
  const ready=()=>warning.waitFor({state:'attached'})
  const safe=()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))
  await page.goto(origin+'?sample=1')
  await ready()
  await page.evaluate(setup)
  assert.equal(await page.evaluate(safe),true,'untouched demo')

  await page.evaluate(()=>hold('photos'))
  await click('#undo')
  assert.equal(await page.evaluate(safe),false,'unacknowledged Undo')
  assert.ok(await warning.isHidden(),'the amber warning stays hidden during a slow save')
  const [type]=await Promise.all([
    page.waitForEvent('dialog').then(async dialog=>{await dialog.dismiss();return dialog.type()}),
    page.evaluate(()=>location.reload()),
  ])
  assert.equal(type,'beforeunload')
  assert.ok(await loc('#redo').isEnabled(),'staying in the tab preserves Undo')

  await page.evaluate(()=>hold('photos'))
  await click('#star4')
  await page.evaluate(()=>release(0))
  await page.waitForFunction(()=>started(1))
  assert.equal(await page.evaluate(safe),false,'rating still queued after Undo')
  await page.evaluate(()=>release(1))
  await page.waitForFunction(safe)

  // Insert the lock just after the edit was queued, before its thumbnail.
  await page.evaluate(()=>document.querySelector('#redo').addEventListener('click',()=>{
    window.thumbnail=false
    hold('thumbs')
  },{once:true}))
  await click('#redo')
  await page.waitForFunction(()=>window.thumbnail)
  await loc('#storage-warning[aria-busy="false"]').waitFor({state:'attached'})
  assert.equal(await page.evaluate(safe),true,'thumbnail alone')
  await page.evaluate(()=>release(2))
  await page.reload()
  await ready()
  assert.ok(await loc('#undo').isEnabled())
  assert.equal(await loc('#stars .filled').count(),4)
  assert.equal(await page.evaluate(safe),true,'clean reload')

  await page.evaluate(setup)
  await page.evaluate(()=>{window.rejectNext=true})
  await click('#undo')
  await warning.waitFor()
  assert.equal(await page.evaluate(safe),false,'failed save')
  await warning.click()
  await click('#storage-retry')
  await warning.waitFor({state:'hidden'})
  await page.waitForFunction(safe)
  await page.reload()
  await ready()
  assert.ok(await loc('#redo').isEnabled(),'retry preserved Undo')
  assert.equal(await page.evaluate(safe),true,'acknowledged retry')

  await page.evaluate(setup)
  await page.evaluate(()=>hold('photos'))
  await click('#photos [data-index="1"]')
  await page.waitForFunction(()=>window.lastPhoto==='demo-2')
  assert.equal(await page.evaluate(safe),true,'opening a fresh sample')
  await page.evaluate(()=>release(0))
  assert.deepEqual(errors,[])
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    await exercise(await browser.newPage({viewport:{width:1400,height:940}}))
    console.log(name,'pending edits, reload and retry passed')
  }finally{await browser.close()}
}
