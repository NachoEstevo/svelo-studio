// Exercise Projects in disposable browser contexts without requesting real permissions.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function exercise(page) {
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.goto(origin+'?sample=1')
  await page.locator('#storage-warning').waitFor({state:'attached'})
  await page.evaluate(()=>{
    window.requests=0
    window.manager={
      persisted:async()=>false,
      estimate:async()=>({usage:2**20,quota:5*2**20}),
      persist(){
        window.requests++
        window.active=navigator.userActivation?.isActive??true
        return new Promise(resolve=>{window.decide=resolve})
      }
    }
    Object.defineProperty(navigator,'storage',{get:()=>window.manager})
  })

  const button=page.locator('#storage-persist')
  const space=page.locator('#storage-space')
  const state=label=>page.locator('#storage-state[data-state="'+label+'"]').waitFor()
  const click=id=>page.locator('#'+id).click()
  async function open(label) {
    await click('file-menu')
    await click('project')
    await state(label)
    await click('browser-storage summary')
    assert.ok(await page.locator('#dialog').evaluate(d=>d.scrollWidth<=d.clientWidth))
  }
  await open('best-effort')
  assert.match(await space.textContent(),/1 MiB used · 4 MiB available/)
  await button.evaluate(b=>b.click())
  assert.equal(await page.evaluate(()=>requests),0,'opening the panel and synthetic clicks must not prompt')
  await button.click()
  await state('requesting')
  assert.equal(await page.evaluate(()=>active),true)
  assert.ok(await button.isDisabled())
  assert.ok(await page.locator('#project-save').isEnabled(),'backups remain available')
  await page.evaluate(()=>decide(false))
  await state('declined')
  assert.ok(await button.isHidden())
  await click('close')

  await page.evaluate(()=>{manager.persist=async()=>{throw Error('Blocked')}})
  await open('best-effort')
  await button.press('Enter')
  await state('failed')
  assert.ok(await button.isEnabled())
  await page.evaluate(()=>{
    manager.persist=async()=>{
      manager.persisted=async()=>true
      manager.estimate=async()=>({usage:2**20,quota:9*2**20})
      return true
    }
  })
  await button.click()
  await state('persistent')
  assert.ok(await button.isHidden())
  assert.match(await space.textContent(),/8 MiB available/)
  await click('close')

  await page.evaluate(()=>{manager.estimate=async()=>{throw Error('No estimate')}})
  await open('persistent')
  assert.ok(await button.isHidden())
  assert.match(await space.textContent(),/unavailable/)
  await click('close')
  await page.evaluate(()=>{window.manager=undefined})
  await open('unavailable')
  assert.ok(await button.isHidden())
  assert.ok(await page.locator('#project-save').isEnabled())
  await click('close')

  // A grant for the origin does not imply that this tab can use IndexedDB.
  await page.addInitScript(()=>{
    Object.defineProperty(window,'indexedDB',{get(){throw Error('Blocked')}})
    Object.defineProperty(navigator,'storage',{value:{persisted:async()=>true,persist:async()=>true}})
  })
  await page.reload()
  await page.locator('#storage-warning').waitFor({state:'attached'})
  await open('disconnected')
  assert.ok(await button.isHidden())
  assert.ok(await page.locator('#project-save').isEnabled())
  assert.deepEqual(errors,[])
}

for (const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']) {
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try {
    const viewport=name==='chrome'?{width:1400,height:940}:{width:360,height:640}
    await exercise(await browser.newPage({viewport}))
    console.log(name,'storage checks, consent, refusal, retry, estimates and fallback passed')
  } finally {await browser.close()}
}
