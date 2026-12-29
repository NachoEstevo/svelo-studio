// Run with the local app on PORT.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const url='http://127.0.0.1:'+Number(process.env.PORT||4173)+'/?sample=1'
for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1366,height:768}})
    page.setDefaultTimeout(10000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(url)
    await page.waitForSelector('#hist')
    await page.keyboard.press('p')
    const film=page.locator('#styles button.style').filter({hasText:'Last Train'})
    const print=page.getByLabel('Film print curves')
    const amount=page.locator('#styles input[type=range]')
    await film.click()
    assert.equal(await print.isChecked(),false)
    await print.click()
    await amount.fill('57')
    assert.equal(await print.isChecked(),true)
    await print.click()
    assert.equal(await print.isChecked(),false)
    await page.click('#undo')
    assert.equal(await print.isChecked(),true)
    assert.equal(await amount.inputValue(),'57')
    await page.click('#redo')
    assert.equal(await print.isChecked(),false)
    await page.setViewportSize({width:390,height:844})
    await film.click()
    await print.click()
    assert.equal(await print.isChecked(),true)
    assert.ok(await print.evaluate(input=>input.getBoundingClientRect().right<=innerWidth))
    assert.deepEqual(errors,[])
    console.log(engine,'Film print curves, amount, undo and redo passed')
  }finally{await browser.close()}
}
