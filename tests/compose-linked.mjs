import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(14000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const cmd=id=>page.locator('#compose [data-cmd="'+id+'"]').first().click()
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  const pixels=async()=>{
    await ready()
    return page.evaluate(()=>{
      const c=document.getElementById('cp-canvas'),ctx=c.getContext('2d')
      return Array.from(ctx.getImageData(c.width/2,c.height/2,20,20).data).reduce((a,b)=>a+b)
    })
  }
  try{
    await page.goto(origin+'?sample=1')
    await page.waitForSelector('#hist')
    await page.click('#compose-open')
    await ready()
    await cmd('copy')
    const before=await pixels()
    await cmd('develop')
    await page.waitForSelector('#compose',{state:'detached'})
    await page.locator('.exposure input[type=range]').first().evaluate(el=>{
      el.value='2'
      for(const t of ['input','change'])el.dispatchEvent(new Event(t,{bubbles:true}))
    })
    await page.click('#compose-open')
    assert.equal(await pixels(),before)
    await cmd('source')
    await page.waitForSelector('#cp-linked-all')
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-source.jpg'})
    await page.click('#cp-revision .primary')
    const after=await pixels()
    assert.ok(after>before,'updating the linked source should reflect the brighter Develop edit')
    await cmd('undo')
    assert.equal(await pixels(),before)
    await cmd('redo')
    assert.equal(await pixels(),after)
    await page.locator('.cp-current [data-op=visible]').click()
    assert.equal(await pixels(),after,'the underlying copy is up to date')
    await page.locator('.cp-current [data-op=visible]').click()
    await cmd('source')
    await page.click('#cp-unlink')
    await page.waitForSelector('[aria-label="Link to Develop"]')
    assert.equal(await pixels(),after)
    await cmd('undo')
    await ready()
    await cmd('develop')
    await page.waitForSelector('#compose',{state:'detached'})
    await page.reload()
    await page.waitForSelector('#hist')
    await page.click('#compose-open')
    await page.waitForSelector('[aria-label="Update from Develop"]')
    assert.equal(await pixels(),after)
    assert.deepEqual(errors,[])
    console.log('PASS',engine,'linked Develop updates, preview, grouped undo and redo, unlink and reload')
  }catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-link-failed.jpg'})
    console.error(errors)
    throw error
  }finally{await browser.close()}
}
