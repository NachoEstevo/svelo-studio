// Run against the source server with the external Playwright installation.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

async function checkLayout(page,width,height){
  await page.setViewportSize({width,height})
  const blocked=await page.evaluate(async()=>{
    const nav=document.querySelector('#switcher')
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(nav.getAnimations({subtree:true}).map(a=>a.finished))
    const panel=document.querySelector('#panel')
    const blocked=panel.scrollWidth>panel.clientWidth+1?['panel']:[]
    for(const b of document.querySelectorAll('header button,nav button,#done')){
      const r=b.getBoundingClientRect()
      if(!r.width||b.disabled)continue
      if(r.left<0||r.right>innerWidth||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))blocked.push(b.id)
    }
    return blocked
  })
  assert.deepEqual(blocked,[],width+' × '+height+' blocked controls '+blocked)
}

async function exercise(page){
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const loc=s=>page.locator(s)
  const click=s=>loc(s).click()
  const press=key=>page.keyboard.press(key)
  await page.goto(origin+'?sample=1')
  await loc('#hist').waitFor()
  await click('.thumb[title="Tokyo.jpg"]')
  await loc('#filename').filter({hasText:'Tokyo.jpg'}).waitFor()
  await loc('#busy').waitFor({state:'hidden'})
  await loc('#zoom').selectOption('100')
  await loc('#zoom').blur()
  await click('#open-retouch')
  await click('#wire-preset')
  assert.equal(await loc('#patch-snap').isChecked(),true)
  assert.equal(await loc('#patch-shape .active').innerText(),'Line')
  assert.equal(await loc('#patch-controls input[aria-label="Width (px) value"]').inputValue(),'8')
  await loc('#retouch[aria-pressed=true] .i-repair').waitFor()
  assert.equal(await loc('#zoom').inputValue(),'100')
  assert.equal(await loc('#panel-title h2').innerText(),'Retouch')
  assert.equal(await loc('.lens-controls,#hist').count(),0)
  assert.equal(await loc('#patch-modes .active').innerText(),'Auto')
  await loc('#stage').click()
  await loc('#repair-select').waitFor()
  for(const mode of ['Heal','Clone']){
    await loc('#patch-modes button').filter({hasText:mode}).click()
    await click('#patch-source')
    assert.equal(await loc('#patch-source').getAttribute('aria-pressed'),'true')
    await loc('#stage').click()
    assert.equal(await loc('#patch-source').getAttribute('aria-pressed'),'false')
  }
  await press('q')
  await loc('#hist').waitFor()
  assert.equal(await loc('#zoom').inputValue(),'100')
  await click('#fold-optics')
  await click('#patch-tool')
  assert.equal(await loc('#patch-modes .active').innerText(),'Clone')
  await click('#repair-tool')
  await loc('#stage').click()
  assert.equal(await loc('#repair-select').inputValue(),'1')
  await click('#retouch')
  await click('#repair-tool')
  assert.equal(await loc('#repair-select').inputValue(),'1')
  await press('Escape')
  await loc('#hist').waitFor()
  await click('#retouch')
  for(const size of [[1101,700],[800,590],[560,320],[320,568],[380,844],[390,844],[436,844]]){
    await checkLayout(page,...size)
    await click('#repair-tool')
    await click('#patch-tool')
    await loc('#patch-controls .opacity input[type=range]').scrollIntoViewIfNeeded()
  }
  const remove=page.getByRole('button',{name:'Remove in Compose',exact:true})
  await remove.focus()
  await press('Enter')
  await loc('[data-cmd="patch-remove"][aria-pressed=true]').waitFor()
  await loc('[data-cmd="remove-object"][aria-pressed=true]').waitFor()
  assert.equal(await loc('[data-cmd="remove-preview"]').count(),0)
  await click('[data-cmd="text"]')
  await loc('#cp-text').waitFor()
  await click('[data-cmd="develop"]')
  await loc('#remove-in-compose:focus').waitFor()
  await remove.click()
  await loc('#cp-retouch-photo').waitFor()
  assert.equal(await loc('[data-cmd="remove-object"]').count(),0)
  await loc('#cp-retouch-photo').selectOption({index:1})
  await loc('[data-cmd="remove-object"][aria-pressed=true]').waitFor()
  await click('#cp-stack-tab')
  await click('#cp-stack [data-cmd="lock"]')
  await click('[data-cmd="develop"]')
  await remove.click()
  await loc('#cp-inspector [data-cmd="lock"]').waitFor()
  assert.equal(await loc('[data-cmd="remove-object"]').count(),0)
  await click('#cp-inspector [data-cmd="lock"]')
  await loc('[data-cmd="remove-object"][aria-pressed=true]').waitFor()
  await click('[data-cmd="develop"]')
  await click('#done')
  await loc('#hist').waitFor()
  assert.deepEqual(errors,[])
}

for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    await exercise(await browser.newPage({viewport:{width:1440,height:900},hasTouch:true}))
    console.log(name,'Develop Retouch passed')
  }finally{await browser.close()}
}
