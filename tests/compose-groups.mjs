import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

async function check(page,mobile,name){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(9000)
  const el=s=>page.locator(s)
  const click=s=>el(s).click()
  const layers=()=>mobile?click('#cp-stack-tab'):null
  const ready=async()=>{await el('#cp-busy').waitFor({state:'hidden'})}
  await page.goto(base+'?example=compose')
  await click('#cp-demo')
  await page.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===3)
  await ready()
  await layers()
  if(mobile)await click('#cp-stack [data-cmd=group]')
  else await page.keyboard.press('Control+g')
  await el('#cp-group-name').fill('Postcard')
  await click('#cp-group .primary')
  const edit='[aria-label="Edit group Postcard"]'
  await click('[aria-label="Collapse Postcard"]')
  assert.equal(await el('.cp-layer:visible').count(),1)
  await click('[aria-label="Expand Postcard"]')
  assert.equal(await el('.cp-layer:visible').count(),3)
  await click('[aria-label="Hide group Postcard"]')
  await el('#cp-frame').waitFor({state:'hidden'})
  await click('[aria-label="Show group Postcard"]')
  await click(edit)
  await el('#cp-group-opacity').fill('43')
  await el('#cp-group-blend').selectOption('screen')
  await click('#cp-group .primary')
  assert.match(await el(edit).textContent(),/43%/)
  await click(edit)
  await click('#cp-group [value=copy]')
  await layers()
  assert.equal(await el('.cp-folder').count(),2)
  assert.equal(await el('.cp-layer').count(),5)
  await click('#compose [data-cmd=undo]')
  await ready()
  assert.equal(await el('.cp-folder').count(),1)
  await layers()
  await click('#cp-stack [data-cmd=adjustment]')
  if(mobile)await click('#cp-properties-tab')
  await click('#cp-inspector [data-cmd=mask]')
  await el('select[data-pref=shape]').selectOption('linear')
  const b=await el('#cp-canvas').boundingBox()
  await page.mouse.move(b.x+b.width*.15,b.y+b.height*.5)
  await page.mouse.down()
  await page.mouse.move(b.x+b.width*.8,b.y+b.height*.5,{steps:12})
  await page.mouse.up()
  await ready()
  await el('.cp-current .cp-matte').waitFor({state:'attached'})
  await layers()
  await el(edit).waitFor()
  if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+name+'-layers.png'})
  assert.equal(await el('#cp-layers').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
  await click(edit)
  await click('#cp-group [value=split]')
  assert.equal(await el('.cp-folder').count(),0)
  await click('#compose [data-cmd=undo]')
  await ready()
  await el(edit).waitFor({state:'attached'})
  assert.deepEqual(errors,[])
}

const args=process.argv.slice(2)
for(const name of args.length?args:['chrome','webkit','iphone','android']){
  const mobile=['android','iphone'].includes(name)
  const browser=['chrome','android'].includes(name)?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage({viewport:mobile?{width:360,height:800}:{width:1360,height:860},isMobile:mobile,hasTouch:mobile})
  try{
    await check(page,mobile,name)
    console.log('PASS',name,'Compose groups, history, visibility and local adjustments')
  }catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+name+'-failure.jpg'})
    throw error
  }finally{await browser.close()}
}
