import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {openAsBlob} from 'node:fs'
import {readRow} from './read-png.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+(process.env.PORT||4173)

async function exercise(page,engine){
  const wait=()=>page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
  const el=selector=>page.locator(selector)
  const key=k=>page.keyboard.press(k)
  const command=id=>el('[data-cmd="'+id+'"]').first().click()
  const picks=el('.cp-pick')
  const rows=el('.cp-layer')
  const action=async(id,index=0)=>{
    await rows.nth(index).click({button:'right'})
    await el('[data-action="'+id+'"]').click()
  }
  const edit=async text=>{
    await el('#cp-text').fill(text)
    await key('Escape')
  }
  const open=async()=>{
    await page.click('#compose-open')
    await wait()
  }
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(20000)
  // A click while Develop still loads used to be silently discarded.
  let disabledDuringLoad
  await page.route('**/assets/photos/1.jpg',async route=>{
    disabledDuringLoad=await el('#compose-open').isDisabled()
    await route.continue()
  },{times:1})
  await page.goto(origin+'?sample=1')
  await open()
  assert.equal(disabledDuringLoad,true)
  await command('text')
  await edit('HHH')
  await action('smart-text')
  assert.equal(await el('#cp-inspector h2').textContent(),'Smart Text')
  await action('copy')
  await edit('HHHHH')
  await picks.nth(1).click()
  assert.equal(await el('#cp-text').inputValue(),'HHHHH')
  await picks.first().click()
  await key('e')
  await el('[data-cmd="erase"].active').waitFor()
  const b=await el('#cp-canvas').boundingBox()
  const stroke=async()=>{
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2)
    await wait()
  }
  await stroke()
  await el('.cp-current .cp-matte').waitFor()
  assert.equal(await el('.cp-matte').count(),1)
  const [w,h]=(await el('#cp-size').textContent()).split(' × ').map(Number)
  async function alpha(){
    await command('export')
    await page.selectOption('#cp-out [name=scope]','selected')
    await page.selectOption('#cp-out [name=format]','png16')
    await page.selectOption('#cp-out [name=colorSpace]','display-p3')
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-out-save')])
    await wait()
    const row=await readRow(await openAsBlob(await file.path()),w,Math.floor(h/2),true)
    assert.ok(row.some((v,i)=>i%4===3&&v>60000),'No remaining text')
    return row[4*Math.floor(w/2)+3]
  }
  assert.equal(await alpha(),0,'Erased type pixel visible')
  await action('reveal-brush')
  await stroke()
  assert.equal(await alpha(),65535,'Painted-back type pixel missing')
  await command('undo')
  await wait()
  await action('edit-text')
  await edit('HELLO')
  await page.waitForFunction(()=>document.querySelector('#cp-status')?.textContent==='Saved locally')
  await command('develop')
  await el('#compose').waitFor({state:'detached'})
  await page.reload()
  await open()
  assert.equal(await el('.cp-matte').count(),1)
  await picks.nth(1).click()
  assert.equal(await el('#cp-text').inputValue(),'HELLO')
  await action('detach-text',1)
  await edit('Independent')
  await picks.first().click()
  assert.equal(await el('#cp-text').inputValue(),'HELLO')
  assert.equal(await el('.cp-current .cp-matte').count(),1)
  await command('shape')
  await page.selectOption('[data-pref="shape"]','linear')
  await page.mouse.move(b.x+b.width*.45,b.y+b.height/2)
  await page.mouse.down()
  await page.mouse.move(b.x+b.width*.55,b.y+b.height/2,{steps:5})
  await page.mouse.up()
  await wait()
  assert.equal(await el('.cp-current .cp-matte').count(),1)
  assert.deepEqual(errors,[])
  console.log('PASS',engine,'linked typing, local erasure, P3 16-bit alpha, reveal, undo, reopen, detach and gradient')
}
for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:910}})
  try{await exercise(page,name)}
  catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+name+'-type-error.png'})
    throw error
  }finally{await browser.close()}
}
