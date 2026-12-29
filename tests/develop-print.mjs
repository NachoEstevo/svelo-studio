// Verify print metadata through the actual download with the panel collapsed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1366,height:768}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    const loc=s=>page.locator(s)
    const shot=async label=>{
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'-'+label+'.png'})
    }
    await page.goto(origin+'/?sample=1')
    await loc('#hist').waitFor()
    await page.click('#open-retouch')
    assert.match(await loc('#wire-preset').innerText(),/8 px/)
    assert.ok(await loc('#patch-shape').evaluate(el=>el.parentElement.nextElementSibling.contains(document.querySelector('#patch-snap'))))
    await loc('#wire-preset').press('Enter')
    await loc('#wire-preset:focus').waitFor()
    assert.equal(await loc('#patch-shape [aria-pressed=true]').innerText(),'Line')
    assert.equal(await loc('#patch-snap').isChecked(),true)
    for(const [width,height] of [[1366,768],[390,844],[320,568],[568,320]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>Promise.allSettled(document.querySelector('#switcher').getAnimations({subtree:true}).map(a=>a.finished)))
      await loc('#wire-preset').scrollIntoViewIfNeeded()
      assert.ok(await loc('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await shot('retouch-'+width)
      await page.click('#export')
      const summary=loc('#density summary')
      assert.equal(await loc('#ppi').isVisible(),false)
      await shot('export-'+width)
      if(await loc('#format option[value=tiff16]').count()){
        await page.selectOption('#format','tiff16')
        assert.match(await summary.innerText(),/300 ppi/)
        await page.selectOption('#format','jpeg')
      }
      await page.selectOption('#edge','1080')
      const size=await loc('#output-size').innerText()
      await summary.click()
      await page.selectOption('#ppi','360')
      assert.match(await loc('#print-size').innerText(),/7\.6 × 5\.1 cm/)
      assert.equal(await loc('#output-size').innerText(),size)
      await page.waitForFunction(()=>{
        const area=document.querySelector('.export-options').getBoundingClientRect()
        const size=document.querySelector('#print-size').getBoundingClientRect()
        return size.bottom<=area.bottom+1&&size.top>=area.top
      })
      await shot('print-'+width)
      await summary.click()
      assert.match(await summary.innerText(),/360 ppi/)
      assert.match(await loc('#download-size').innerText(),/360 ppi/)
      if(await loc('#format option[value=webp]').count()){
        await page.selectOption('#format','webp')
        assert.equal(await summary.isVisible(),false)
        assert.doesNotMatch(await loc('#download-size').innerText(),/ppi/)
        await page.selectOption('#format','jpeg')
        assert.match(await summary.innerText(),/360 ppi/)
      }
      assert.ok(await loc('.export-options').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      assert.ok(await loc('#download').evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
      if(width===320){
        const pending=page.waitForEvent('download')
        await page.click('#download')
        const download=await pending
        const data=await readFile(await download.path())
        const offset=data.indexOf('JFIF\0')
        assert.ok(offset>0)
        assert.equal(data[offset+7],1)
        assert.equal(data.readUInt16BE(offset+8),360)
        assert.equal(data.readUInt16BE(offset+10),360)
        await download.delete()
      }else await page.click('#close')
    }
    assert.deepEqual(errors,[])
    console.log(name,'Develop wire controls and print resolution passed')
  }finally{await browser.close()}
}
