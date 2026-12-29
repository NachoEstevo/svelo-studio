// Live editor check. The sample landscape used to produce a confident-looking
// portrait mask. Keep it editable and show a transient hint in each workspace.
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const portrait=fileURLToPath(new URL('../assets/photos/portrait.jpg',import.meta.url))

async function warning(page){
  const el=selector=>page.locator(selector).first()
  const click=selector=>el(selector).click()
  const clear=async()=>assert.equal(await page.locator('.people-hint').count(),0)
  const settle=()=>el('#cp-busy').waitFor({state:'hidden'})
  const notice=async pattern=>{
    const hint=el('.people-hint')
    assert.match(await hint.textContent(),pattern)
    assert.ok(await hint.evaluate(node=>{
      const rect=node.getBoundingClientRect()
      return rect.height>0&&rect.top>=0&&rect.bottom<=innerHeight&&node.scrollWidth<=node.clientWidth
    }),'The advisory must fit in the viewport')
  }
  await page.goto(origin+'?sample=1')
  await page.waitForFunction(()=>document.getElementById('filename')?.textContent.includes('Fitz Roy')&&document.getElementById('busy').hidden)
  await click('#masks')
  await click('#new-portrait')
  await click('[data-select=people]')
  await el('#mask-list .mask-row').waitFor()
  await notice(/Subject/)
  await click('#new-subject')
  await clear()
  await click('.selection-status button')
  assert.ok(await el('#mask-list+.hint').isVisible())
  await click('#edit')
  await clear()
  await click('#compose-open')
  await el('#cp-board').waitFor()
  await settle()
  const people=async()=>{
    await click('.cp-rail [data-cmd=subject]')
    await el('#cp-kind').selectOption('people')
    await click('[data-cmd=detect]')
    await settle()
    assert.ok(await el('.cp-matte').count())
  }
  await people()
  await notice(/Object/)
  await el('#cp-kind').selectOption('subject')
  await clear()
  await click('[data-cmd=remove-mask]')
  await clear()
  await click('.cp-rail [data-cmd=move]')
  await click('[data-cmd=behind]')
  await el('#cp-foreground').selectOption('people')
  await click('#cp-behind-form button')
  await settle()
  assert.equal(await el('#cp-count').textContent(),'3')
  await notice(/Foreground.*Object/)
  await click('.cp-rail [data-cmd=hand]')
  await clear()
  await el('#cp-images').setInputFiles(portrait)
  await settle()
  await people()
  await clear()
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const errors=[]
  try{
    for(const width of [1440,390,320]){
      const isMobile=width<760
      const page=await browser.newPage({viewport:{width,height:width===320?568:870},isMobile,hasTouch:isMobile})
      page.setDefaultTimeout(8000)
      page.on('pageerror',e=>errors.push(e.message))
      await warning(page)
      assert.deepEqual(errors,[])
      console.log(engine,width,'Develop, Compose, foreground and portrait confidence passed')
      await page.close()
    }
  }finally{await browser.close()}
}
