// Opt in with PLAYWRIGHT=/path/to/playwright node tests/live-site.mjs [public site root].
// Use the canonical origin. No account, tokens, existing profile or saved downloads.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const marker='svelo-local-check'
let stage='public URL',blocked=0,errors=0,reads=0

function target() {
  const url=new URL(process.argv[2]||'http://127.0.0.1:'+Number(process.env.PORT||4173))
  const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
  assert.ok(url.protocol==='https:'||local&&url.protocol==='http:')
  assert.equal(url.href,url.origin+'/')
  return url.origin
}

async function exportPNG(page) {
  await page.locator('#export').click()
  await page.locator('#format').selectOption('png')
  await page.locator('#edge').selectOption('-1')
  await page.locator('#custom').fill('120')
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()])
  assert.ok(file.url().startsWith('blob:'))
  assert.equal(file.suggestedFilename(),marker+'-Svelo.png')
  const png=await readFile(await file.path())
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  // Decode the download independently and reject a blank frame.
  const image=await page.evaluate(async data=>{
    const pixels=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    const bitmap=await createImageBitmap(new Blob([pixels],{type:'image/png'}))
    const {width,height}=bitmap
    const ctx=new OffscreenCanvas(width,height).getContext('2d')
    ctx.drawImage(bitmap,0,0)
    bitmap.close()
    const rgba=ctx.getImageData(0,0,width,height).data
    return [width,height,rgba.some((v,i)=>i%4===0&&Math.abs(v-rgba[0])>20)]
  },png.toString('base64'))
  assert.deepEqual(image,[120,80,true])
}

async function smoke(context,origin) {
  const allowed=request=>{
    const url=new URL(request.url())
    return ['GET','HEAD'].includes(request.method())&&url.origin===origin&&
      !url.search&&!url.pathname.includes(marker)&&!request.postDataBuffer()
  }
  // Check observed requests as well as the routable subset (including worker fetches).
  context.on('request',request=>{
    if (!/^https?:/.test(request.url())) return
    if (!allowed(request)) blocked++
    else reads++
  })
  await context.route(/^https?:/,route=>allowed(route.request())?route.continue():route.abort())
  await context.routeWebSocket(/.*/,socket=>{blocked++;return socket.close()})
  context.on('weberror',()=>errors++)
  context.on('console',entry=>{if (entry.type()==='error') errors++})
  context.on('response',response=>{if (response.status()>=400) errors++})

  const page=await context.newPage()
  page.setDefaultTimeout(30000)
  const active=page.locator('.thumb.current[title="'+marker+'.jpg"]')
  const install=page.locator('svelo-install')
  async function ready() {
    await page.waitForFunction(()=>['ready','error','unavailable'].includes(
      document.querySelector('svelo-install')?.dataset.phase),null,{timeout:240000})
    assert.equal(await install.getAttribute('data-phase'),'ready')
    assert.equal(await install.locator('[role="status"]').innerText(),'Ready offline')
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  }

  stage='editor startup'
  const response=await page.goto(origin)
  assert.equal(response.status(),200)
  assert.equal(new URL(page.url()).origin,origin)
  await page.locator('#open-photos').waitFor()
  assert.ok(reads>0&&!blocked&&!errors)
  stage='JPEG import'
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#open-photos').click()])
  const buffer=await readFile(new URL('../assets/photos/1-small.jpg',import.meta.url))
  await picker.setFiles({name:marker+'.jpg',mimeType:'image/jpeg',buffer})
  await active.waitFor()
  stage='PNG export'
  await exportPNG(page)

  stage='Save offline'
  await page.locator('#settings').click()
  await page.locator('svelo-install[data-phase="idle"] [data-save]').click()
  await ready()
  stage='offline reload'
  await context.setOffline(true)
  const reload=await page.reload()
  assert.ok(reload.ok()&&reload.fromServiceWorker())
  assert.equal(await page.evaluate(()=>navigator.onLine),false)
  await active.waitFor()
  await page.locator('#settings').click()
  await ready()
  await page.locator('#close').click()
  stage='offline PNG export'
  await exportPNG(page)
}

async function run() {
  const origin=target()
  stage='temporary Chrome profile'
  const {chromium}=require(process.env.PLAYWRIGHT||'playwright')
  const browser=await chromium.launch({channel:'chrome'})
  try {
    const context=await browser.newContext({viewport:{width:1400,height:920}})
    try { await smoke(context,origin) }
    finally { await context.close() }
    stage='network and console'
    assert.equal(blocked+errors,0)
    console.log('PASS Chrome',browser.version(),'JPEG → 120 × 80 PNG online and offline, cached reload,',
      reads,'same-origin reads, no upload requests or errors')
  } finally { await browser.close() }
}

// Never echo request URLs, console contents, Playwright traces or credential-bearing inputs.
run().catch(()=>{
  console.error('FAIL at',stage,'·',blocked,'disallowed requests ·',errors,'browser or HTTP errors')
  process.exitCode=1
})
