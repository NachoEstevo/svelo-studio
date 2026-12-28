// Use a running source server and a separate Playwright installation.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

// Compare the glyph and the actual text range. Some buttons wrap their
// labels in spans while others contain text nodes directly.
function alignment(){
  const errors=[]
  for(const button of document.querySelectorAll('button:has(>svg.i)')){
    if(button.closest('[inert]')||!button.checkVisibility())continue
    const rect=button.getBoundingClientRect()
    const icon=button.querySelector(':scope >svg.i').getBoundingClientRect()
    if(!icon.width||!rect.width)continue
    const label=button.querySelector(':scope >span')||
      [...button.childNodes].find(n=>n.nodeType===3&&n.textContent.trim())
    const id=button.id||button.dataset.cmd||button.title||button.textContent.trim()
    const center=r=>r.top+r.height/2
    if(Math.abs(center(rect)-center(icon))>1.2)errors.push(id+' icon off center')
    if(!label)continue
    const range=new Range()
    range.selectNodeContents(label)
    const text=range.getBoundingClientRect()
    if(!text.width||!text.height)continue
    if(Math.abs(center(icon)-center(text))>1.5)errors.push(id+' label off center')
  }
  for(const select of document.querySelectorAll('select')){
    const style=getComputedStyle(select)
    if(!select.checkVisibility()||select.closest('[inert]')||style.opacity==='0')continue
    const id=select.id||select.name||select.ariaLabel
    if(parseFloat(style.paddingRight)<30||style.backgroundImage==='none')errors.push(id+' chevron spacing')
    if(select.getBoundingClientRect().right>innerWidth+1)errors.push(id+' overflow')
  }
  return errors
}

async function check(page,width){
  const el=selector=>page.locator(selector).first()
  const click=selector=>el(selector).click()
  const key=k=>page.keyboard.press(k)
  const audit=async()=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    assert.deepEqual(await page.evaluate(alignment),[])
  }
  async function choose(selector,change=true){
    const menu=el(selector)
    const custom=await menu.evaluate(s=>getComputedStyle(s).appearance==='base-select')
    const current=await menu.inputValue()
    if(width<760)assert.equal(custom,false,'Use the native touch picker')
    if(custom){
      await menu.click()
      await page.waitForFunction(()=>document.activeElement?.matches('option'))
      const inside=await menu.evaluate(s=>{
        const b=s.querySelector('option:checked').getBoundingClientRect()
        return s.matches(':open')&&b.width>=100&&b.height>=30&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight
      })
      assert.ok(inside,'Open picker offscreen for '+selector)
      if(change){
        await key('ArrowDown')
        await key('Enter')
      }else await key('Escape')
    }else if(change){
      const value=await menu.evaluate(s=>s.options[s.selectedIndex+1].value)
      await menu.selectOption(value)
    }
    if(change)assert.notEqual(await menu.inputValue(),current,selector+' did not change')
    else assert.equal(await menu.inputValue(),current)
  }
  await page.goto(origin)
  await page.waitForFunction(()=>document.getElementById('filename')?.textContent.includes('Fitz Roy')&&document.getElementById('busy').hidden)
  await page.evaluate(()=>document.fonts.ready)
  await audit()
  await click('#file-menu')
  await audit()
  await click('#file-menu')
  await choose('#zoom',false)
  await choose('#preview-space',false)
  await click('#masks')
  await audit()
  await click('#crop')
  await audit()
  await choose('#crop-aspect',false)
  assert.ok(await el('#crop-aspect').isVisible(),'Escape left Crop')
  await choose('#crop-aspect')
  await click('#done')
  await click('#export')
  await audit()
  await choose('#format')
  await click('#close')
  await click('#library')
  await audit()
  await choose('#library-sort')
  await click('#close')
  await click('#compose-open')
  await el('#cp-board').waitFor()
  await el('#cp-busy').waitFor({state:'hidden'})
  await audit()
  const y=await el('[data-field=y]').inputValue()
  if(await el('#cp-stack-tab').isVisible())await click('#cp-stack-tab')
  await audit()
  await choose('#cp-blend')
  assert.equal(await el('[data-field=y]').inputValue(),y,'Arrow inside a picker moved the layer')
  await click('.cp-rail [data-cmd=subject]')
  await audit()
  await choose('#cp-kind',false)
  assert.ok(await el('#cp-kind').isVisible(),'Escape left Object selection')
  await choose('#cp-kind')
  await click('.cp-rail [data-cmd=move]')
  await click('[data-cmd=behind]')
  await audit()
  await choose('#cp-foreground')
  await click('#close')
  await click('.cp-export')
  await audit()
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    for(const width of [1440,390,320]){
      const isMobile=width<760
      const page=await browser.newPage({viewport:{width,height:860},isMobile,hasTouch:isMobile})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.setDefaultTimeout(10000)
      await check(page,width)
      assert.deepEqual(errors,[])
      console.log(engine,browser.version(),width,'Develop and Compose controls passed')
      await page.close()
    }
  }finally{await browser.close()}
}
