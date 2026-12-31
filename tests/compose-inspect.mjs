import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

async function check(browser,mobile){
  const page=await browser.newPage(mobile?{isMobile:true,hasTouch:true,viewport:{width:320,height:680}}:
    {viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const button=id=>page.locator('#compose [data-cmd="'+id+'"]').first()
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  const cmd=async id=>{
    if(mobile)await button(id).tap()
    else await button(id).click()
    await ready()
  }
  const view=()=>page.evaluate(()=>{
    const {left,top,width,height}=document.querySelector('#cp-page').style
    return {left,top,width,height,zoom:document.querySelector('#cp-zoom').textContent}
  })
  const inspect=async()=>{
    if(mobile)await cmd('remove-inspect')
    else{
      await button('remove-inspect').focus()
      await page.keyboard.press('Space')
      await ready()
    }
    assert.equal((await view()).zoom,'100%')
    assert.equal((await button('remove-inspect').innerText()).trim(),'Back')
    assert.ok(await page.locator('.cp-compare').evaluate(row=>[row,...row.querySelectorAll('button')].every(el=>el.scrollWidth<=el.clientWidth+1)))
  }
  try{
    await page.goto(new URL('/?example=remove',origin).href)
    await page.locator('#cp-demo').click()
    await page.locator('[data-cmd=remove-generate][aria-pressed=true]').waitFor()
    await ready()
    const fit=await view()
    assert.equal(fit.zoom,'Fit')
    await inspect()
    const detail=await view()
    const canvas=page.locator('#cp-canvas')
    const after=await canvas.evaluateHandle(c=>c.getContext('2d').getImageData(0,0,c.width,c.height))
    if(!mobile){
      assert.ok(await button('remove-inspect').evaluate(b=>b===document.activeElement))
      await page.keyboard.press('c')
      await ready()
    }else await cmd('remove-before')
    assert.equal(await button('remove-before').getAttribute('aria-pressed'),'true')
    assert.deepEqual(await view(),detail)
    // Verify changed pixels lie under the center of the board, independent of DPR.
    const offset=await after.evaluate(({width,height,data})=>{
      const canvas=document.querySelector('#cp-canvas'),rect=canvas.getBoundingClientRect()
      const board=document.querySelector('#cp-board').getBoundingClientRect()
      const before=canvas.getContext('2d').getImageData(0,0,width,height).data
      let left=width,right=0,top=height,bottom=0
      for(let i=0;i<data.length;i+=4){
        if(Math.abs(data[i+1]-before[i+1])<15)continue
        const x=i/4%width,y=Math.floor(i/4/width)
        left=Math.min(left,x);right=Math.max(right,x)
        top=Math.min(top,y);bottom=Math.max(bottom,y)
      }
      return {changed:right>left&&bottom>top,
        x:rect.left+(left+right)/2*rect.width/width-board.left-board.width/2,
        y:rect.top+(top+bottom)/2*rect.height/height-board.top-board.height/2}
    })
    await after.dispose()
    assert.ok(offset.changed&&Math.abs(offset.x)<35&&Math.abs(offset.y)<35,JSON.stringify(offset))
    await cmd('remove-smooth')
    assert.deepEqual(await view(),detail)
    assert.equal(await button('remove-after').getAttribute('aria-pressed'),'true')
    await cmd('remove-inspect')
    assert.deepEqual(await view(),fit)
    await inspect()
    await cmd('remove-refine')
    assert.deepEqual(await view(),fit)
    await cmd('plus')
    const zoom=await view()
    assert.notEqual(zoom.zoom,'Fit')
    await cmd('remove-preview')
    await inspect()
    await cmd('minus')
    await cmd(mobile?'remove-cancel':'remove-apply')
    assert.deepEqual(await view(),zoom)
    assert.equal(await page.locator('.cp-layer').count(),mobile?1:2)
    assert.deepEqual(errors,[])
  }finally{await page.close()}
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
  try{
    for(const mobile of [false,true]){
      await check(browser,mobile)
      console.log(engine,mobile?'mobile':'desktop','PASS removal inspection')
    }
  }finally{await browser.close()}
}
