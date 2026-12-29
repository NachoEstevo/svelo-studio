// Optional Chrome-only session teardown check. A live ElementHandle would
// retain a detached tree by itself, so only primitive results cross CDP.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||4173)
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const client=await page.context().newCDPSession(page)
  await page.goto(base+'?sample=1')
  await page.waitForFunction(()=>document.querySelector('#hist')&&document.querySelector('#busy').hidden)
  for(const modal of ['none','project','export']){
    await page.evaluate(()=>document.querySelector('#compose-open').click())
    await page.waitForFunction(()=>!!document.querySelector('.cp-layer')&&document.querySelector('#cp-busy').hidden)
    await page.evaluate(name=>{
      const click=selector=>document.querySelector(selector).click()
      click('[data-cmd=text]')
      window.targets=['compose','cp-text','cp-canvas'].map(id=>new WeakRef(document.getElementById(id)))
      if(name!=='none'){
        click('.cp-'+name)
        if(!document.getElementById('dialog').open)throw Error('Modal did not open')
        click('#close')
      }
      click('[data-cmd=develop]')
    },modal)
    await page.waitForFunction(()=>!document.querySelector('#compose'))
    let retained
    for(let attempt=0;attempt<3;attempt++){
      await page.waitForTimeout(200)
      await client.send('HeapProfiler.collectGarbage')
      retained=await page.evaluate(()=>window.targets.flatMap(ref=>ref.deref()?.id||[]))
      if(!retained.length)break
    }
    assert.deepEqual(retained,[],modal+' retained a detached workspace')
    console.log('PASS',modal,'released workspace and canvas')
  }
}finally{await browser.close()}
