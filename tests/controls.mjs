// Use a running source server and a separate Playwright installation.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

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
    const stacked=getComputedStyle(button).flexDirection==='column'&&label?.getBoundingClientRect?.().width
    if(stacked){
      const mid=r=>r.left+r.width/2
      const text=label.getBoundingClientRect()
      if(Math.abs(mid(rect)-mid(icon))>1.2||Math.abs(mid(icon)-mid(text))>1.5||
         icon.bottom>text.top||text.bottom>rect.bottom+1||text.width>rect.width+1)errors.push(id+' stacked alignment')
      continue
    }
    if(Math.abs(center(rect)-center(icon))>1.2)errors.push(id+' icon off center')
    if(id==='import'&&!label?.getBoundingClientRect?.().width){
      if(Math.abs(icon.left+icon.width/2-rect.left-rect.width/2)>.5)errors.push('compact Import off center')
    }
    if(!label)continue
    const range=new Range()
    range.selectNodeContents(label)
    const text=range.getBoundingClientRect()
    if(!text.width||!text.height)continue
    if(['import','library-import','load-cube'].includes(id)){
      const plus=button.querySelector('svg path').getBoundingClientRect()
      const offset=(plus.left+text.right-rect.left-rect.right)/2
      if(Math.abs(offset)>.85||text.left-plus.right>8)errors.push(id+' visible mark and label off center')
    }
    if(Math.abs(center(icon)-center(text))>1.5)errors.push(id+' label off center')
  }
  for(const select of document.querySelectorAll('select')){
    const style=getComputedStyle(select)
    if(!select.checkVisibility()||select.closest('[inert]')||style.opacity==='0')continue
    const id=select.id||select.name||select.ariaLabel
    if(parseFloat(style.paddingRight)<30||style.backgroundImage==='none')errors.push(id+' chevron spacing')
    if(select.getBoundingClientRect().right>innerWidth+1)errors.push(id+' overflow')
    if(select.matches('#cp-out select[name=edge], [data-field=font]')){
      const available=select.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.font=[style.fontWeight,style.fontSize,style.fontFamily].join(' ')
      for(const option of select.options){
        if(ctx.measureText(option.text).width>available)errors.push(id+' truncates '+option.text)
      }
    }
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
  await page.goto(origin+'?sample=1')
  await page.waitForFunction(()=>document.getElementById('filename')?.textContent.includes('Fitz Roy')&&document.getElementById('busy').hidden)
  await page.evaluate(()=>document.fonts.ready)
  await audit()
  await click('#file-menu')
  await audit()
  await click('#file-menu')
  await choose('#zoom',false)
  await choose('#preview-space',false)
  if(width===1440){
    await click('#plus')
    const zoom=el('#zoom')
    const percent=await el('#zoom-label span').textContent()
    assert.equal(await zoom.inputValue(),percent.slice(0,-1))
    const steps=await zoom.evaluate(s=>[...s.options].map(o=>Number(o.value)))
    assert.deepEqual(steps,[...new Set(steps)].sort((a,b)=>a-b))
    await zoom.focus()
    await key('f')
    assert.equal(await page.locator('#studio.expanded').count(),0,'Typing Fit toggled Focus')
    assert.equal(await zoom.inputValue(),'0')
    assert.ok(await zoom.evaluate(s=>s.matches(':focus')),'Zoom lost keyboard focus')
    assert.equal(await zoom.locator('[data-custom]').count(),0)
    await el('#preview-space').focus()
    await key('d')
    assert.ok(await el('#edit').evaluate(b=>b.classList.contains('active')),'Typing Display P3 left Develop')
    if(await el('#preview-space option[value=display-p3]').isEnabled()){
      assert.equal(await el('#preview-space').inputValue(),'display-p3')
      await el('#preview-space').selectOption('auto')
    }
  }
  await click('#cube')
  await audit()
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
  await choose('#cp-preview-space',false)
  const [badge,zoom]=await Promise.all([el('#cp-preview-space').boundingBox(),el('.cp-zoom').boundingBox()])
  assert.ok(badge.width>=28&&badge.height>=28&&badge.x+badge.width<=zoom.x+1,'Preview space overlaps zoom')
  const y=await el('[data-field=y]').inputValue()
  if(await el('#cp-stack-tab').isVisible())await click('#cp-stack-tab')
  await audit()
  await choose('#cp-blend')
  assert.equal(await el('[data-field=y]').inputValue(),y,'Arrow inside a picker moved the layer')
  const undo=async selector=>{
    await el(selector).focus()
    await key('Control+z')
    await el('#cp-busy').waitFor({state:'hidden'})
  }
  await undo('#cp-blend')
  assert.equal(await el('#cp-blend').inputValue(),'source-over')
  await el('#cp-opacity').press('ArrowLeft')
  assert.equal(await el('#cp-opacity').inputValue(),'99')
  await undo('#cp-opacity')
  assert.equal(await el('#cp-opacity').inputValue(),'100')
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
  await click('.cp-rail [data-cmd=text]')
  await el('[data-field=font]').selectOption('Times New Roman')
  await audit()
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
