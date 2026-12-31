// Exercise the real object detector and the provisional composite on Manatí.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

function snapshot(canvas){
  return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)
}

// Compare in the browser to avoid serializing several million color values.
function difference(reference){
  const canvas=document.querySelector('#cp-canvas')
  const {width,height,data}=reference
  if(width!==canvas.width||height!==canvas.height)throw Error('Canvas dimensions changed')
  const next=canvas.getContext('2d').getImageData(0,0,width,height).data
  let changed=0,rock=0,distant=0
  for(let i=0;i<data.length;i+=4){
    const delta=Math.max(Math.abs(data[i]-next[i]),Math.abs(data[i+1]-next[i+1]),Math.abs(data[i+2]-next[i+2]))
    // Browser canvas readback can change rounding on a later redraw.
    if(delta<=4)continue
    changed++
    const x=(i/4%width)/width,y=Math.floor(i/4/width)/height
    if(x<.5)distant++
    if(x>.74&&x<.92&&y>.17&&y<.41&&delta>20)rock++
  }
  return {changed,rock,distant}
}

async function check(page,engine){
  page.setDefaultTimeout(30000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const canvas=page.locator('#cp-canvas'),layers=page.locator('.cp-layer')
  const button=id=>page.locator('#compose [data-cmd="'+id+'"]').first()
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  const cmd=async id=>{
    await button(id).click()
    await ready()
  }
  const drag=async points=>{
    const b=await canvas.boundingBox()
    const move=([x,y],steps)=>page.mouse.move(b.x+b.width*x,b.y+b.height*y,{steps})
    await move(points[0],1)
    await page.mouse.down()
    for(const point of points.slice(1))await move(point,6)
    await page.mouse.up()
    await ready()
  }
  const same=async(reference,label,count)=>{
    assert.equal(await layers.count(),count,label+' layer count')
    assert.equal((await reference.evaluate(difference)).changed,0,label+' changed pixels')
  }
  await page.goto(new URL('/?sample=1',origin).href)
  await page.waitForSelector('#hist')
  await page.click('.thumb[title="Manatí.jpg"]')
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='Manatí.jpg'&&document.querySelector('#busy').hidden)
  await page.click('#compose-open')
  await ready()
  await cmd('retouch')
  await cmd('patch-remove')
  const source=await layers.getAttribute('data-layer')
  const original=await canvas.evaluateHandle(snapshot)

  // A single brush gesture creates only a preview. Refine returns to the
  // fitted mask. After Apply, the next object needs no tool change.
  await cmd('remove-quick')
  assert.equal(await button('remove-quick').getAttribute('aria-pressed'),'true')
  const size=page.locator('[data-pref=removeSize]')
  await size.fill('52')
  if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-quick.png'})
  await drag([[.8,.26],[.845,.30]])
  await button('remove-apply').waitFor()
  await page.getByText('Auto picked ',{exact:false}).waitFor()
  assert.equal(await layers.count(),1)
  const brushDelta=await original.evaluate(difference)
  assert.ok(brushDelta.rock>100&&brushDelta.distant===0,JSON.stringify(brushDelta))
  await cmd('remove-refine')
  assert.equal(await button('remove-add').getAttribute('aria-pressed'),'true')
  assert.equal(await button('remove-quick').count(),0)
  const fitted=await page.locator('#cp-tint canvas').evaluate(c=>c.toDataURL())
  await cmd('undo')
  assert.equal(await page.locator('#cp-tint canvas').count(),0)
  await cmd('redo')
  assert.ok(await page.locator('#cp-tint canvas').evaluate((c,ref)=>c.toDataURL()===ref,fitted),'Redo lost the fitted outline')
  await cmd('remove-cancel')
  await same(original,'Canceled quick repair',1)
  await drag([[.825,.285]])
  await button('remove-apply').waitFor()
  const tapped=await canvas.evaluateHandle(snapshot)
  await cmd('remove-apply')
  await same(tapped,'Quick tap',2)
  assert.equal(await button('remove-quick').getAttribute('aria-pressed'),'true')
  await cmd('undo')
  await same(original,'Undo quick tap',1)
  await cmd('remove-object')

  // The rock in the surf is enclosed by [x=.74, y=.17, w=.18, h=.24].
  await drag([[.74,.17],[.92,.41]])
  const protectedDraft=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})))
  assert.ok(await protectedDraft(),'A reload would lose the draft')
  const firstMask=await page.locator('#cp-tint canvas').evaluateHandle(snapshot)
  await cmd('remove-alternate')
  assert.equal((await button('remove-alternate').innerText()).trim(),'Use first selection')
  await cmd('remove-alternate')
  assert.equal((await button('remove-alternate').innerText()).trim(),'Try another selection')
  assert.ok(await firstMask.evaluate(({data})=>{
    const c=document.querySelector('#cp-tint canvas')
    const restored=c.getContext('2d').getImageData(0,0,c.width,c.height).data
    return data.every((v,i)=>i%4!==3||Math.abs(v-restored[i])<2)
  }),'Did not restore the original object outline')
  await page.locator('[data-pref=removeMargin]').fill('5')
  await cmd('remove-clear')
  assert.equal(await button('remove-preview').count(),0)
  await cmd('undo')
  await cmd('remove-preview')
  await button('remove-apply').waitFor()
  assert.equal(await layers.count(),1,'Preview added a permanent layer')
  const delta=await original.evaluate(difference)
  assert.ok(delta.rock>400,'Expected a visible change on the rock '+JSON.stringify(delta))
  assert.equal(delta.distant,0,'Remove changed the opposite half of the photo')
  const smooth=await canvas.evaluateHandle(snapshot)
  await cmd('remove-texture')
  const preview=await canvas.evaluateHandle(snapshot)
  assert.ok((await smooth.evaluate(difference)).rock>100,'Texture should change the fill')
  await cmd('remove-smooth')
  await same(smooth,'Smooth fill',1)
  await cmd('remove-texture')
  await same(preview,'Texture fill',1)
  await cmd('remove-generate')
  const generated=await canvas.evaluateHandle(snapshot)
  assert.ok((await preview.evaluate(difference)).rock>100,'Generate did not replace the fill')
  assert.equal((await original.evaluate(difference)).distant,0)
  await cmd('remove-detail')
  const sharper=await canvas.evaluateHandle(snapshot)
  assert.ok((await generated.evaluate(difference)).rock>50,'Detail did not offer another proposal')
  await cmd('remove-soft')
  assert.ok((await sharper.evaluate(difference)).rock>50,'Soft did not offer another proposal')
  await cmd('remove-natural')
  await same(generated,'Restore Natural',1)
  await cmd('remove-smooth')
  await same(smooth,'Switch from Generate',1)
  await cmd('remove-generate')
  await same(generated,'Restore generated background',1)
  await cmd('remove-texture')
  await cmd('remove-before')
  await same(original,'Before',1)
  await cmd('remove-after')
  await same(preview,'After',1)
  await cmd('remove-apply')
  await same(preview,'Apply',2)
  assert.equal(await layers.first().locator('.cp-pick span').innerText(),'Remove')
  assert.equal(await page.locator('.cp-layer.cp-current').getAttribute('data-layer'),source)
  await cmd('undo')
  await same(original,'Undo',1)
  await cmd('redo')
  await same(preview,'Redo',2)

  // A second draft must be disposable without disturbing the first repair.
  await cmd('remove-lasso')
  await drag([[.4,.14],[.42,.14],[.42,.17],[.4,.17],[.4,.14]])
  await button('remove-clear').waitFor()
  await cmd('remove-clear')
  await cmd('remove-add')
  await page.locator('[data-pref=removeSize]').fill('40')
  await drag([[.42,.15],[.45,.17]])
  await cmd('remove-erase')
  await drag([[.42,.15],[.43,.15]])
  assert.equal(await page.locator('#cp-tint canvas').count(),2,'Expected the protection overlay')
  await cmd('undo')
  assert.equal(await page.locator('#cp-tint canvas').count(),1)
  await cmd('redo')
  await page.locator('.cp-shield').waitFor()
  await page.locator('[data-pref=removeMargin]').fill('23')
  await cmd('remove-auto')
  await button('remove-apply').waitFor()
  await page.getByText('Auto picked ',{exact:false}).waitFor()
  assert.ok(await preview.evaluate(({data,width,height})=>{
    const k=4*(Math.floor(height*.15)*width+Math.floor(width*.43))
    const now=document.querySelector('#cp-canvas').getContext('2d').getImageData(0,0,width,height).data
    return [0,1,2].every(c=>Math.abs(now[k+c]-data[k+c])<=4)
  }),'Erase must protect against the margin')
  assert.ok((await preview.evaluate(difference)).distant>20,'No painted preview on the left')
  await cmd('remove-refine')
  await cmd('remove-cancel')
  await same(preview,'Cancel',2)
  await cmd('undo')
  await same(original,'Canceled draft entered history',1)
  await cmd('redo')
  await same(preview,'Redo after cancel',2)
  // A second click must work immediately, including during PNG encoding.
  await cmd('remove-add')
  const b=await canvas.boundingBox()
  for(let i=0;i<8;i++)await page.mouse.click(b.x+b.width*(.15+.08*i),b.y+b.height*.6)
  await ready()
  const count=()=>page.locator('#cp-tint canvas').evaluate(c=>{
    const ctx=c.getContext('2d')
    let count=0
    for(let i=0;i<8;i++)if(ctx.getImageData(c.width*(.15+.08*i),c.height*.6,1,1).data[3]>200)count++
    return count
  })
  assert.equal(await count(),8,'Missing fast strokes')
  await cmd('undo')
  assert.equal(await count(),7)
  await cmd('redo')
  assert.equal(await count(),8)
  await page.keyboard.press('Escape')
  await ready()
  await same(preview,'Canceled brush taps',2)
  assert.deepEqual(errors,[])
  console.log(engine,'PASS Remove preview, apply, undo, redo, brush, cancel',delta)
}

// Check the public entry point in a fresh library on a small touchscreen.
async function example(browser,engine){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    const url=new URL(r.url())
    if(url.protocol.startsWith('http')&&(url.origin!==new URL(origin).origin||r.method()!=='GET'))errors.push(r.url())
  })
  const cmd=id=>page.locator('#compose [data-cmd="'+id+'"]').first().tap()
  const names=()=>page.locator('.cp-pick span').allTextContents()
  try{
    await page.goto(new URL('/?example=remove',origin).href)
    await page.locator('#cp-demo').tap()
    await page.locator('[data-cmd=remove-generate][aria-pressed=true]').waitFor()
    assert.equal(new URL(page.url()).search,'')
    assert.deepEqual(await names(),['Misty Forest · Remove'])
    await cmd('remove-before')
    const protectedLayer=await page.locator('#cp-stack').evaluate(el=>el.inert)
    assert.ok(protectedLayer)
    await cmd('remove-after')
    await cmd('remove-apply')
    await page.waitForFunction(()=>document.querySelector('#cp-status').textContent==='Saved locally')
    await cmd('remove-quick')
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-quick-mobile.png'})
    const frame=await page.locator('#cp-canvas').boundingBox()
    await page.touchscreen.tap(frame.x+frame.width*.42,frame.y+frame.height*.51)
    await page.locator('[data-cmd=remove-apply]').waitFor()
    await cmd('remove-cancel')
    assert.deepEqual(await names(),['Remove','Misty Forest · Remove'])
    await cmd('develop')
    await page.waitForSelector('#compose',{state:'detached'})
    await page.locator('#compose-open').tap()
    await page.waitForSelector('.cp-pick',{state:'attached'})
    assert.deepEqual(await names(),['Remove','Misty Forest · Remove'])
    assert.deepEqual(errors,[])
    console.log(engine,'PASS Remove demo, mobile touch, local restore')
  }catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-demo.jpg'})
    throw error
  }finally{await page.close()}
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:engine}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  try{
    await check(page,engine)
    await example(browser,engine)
  }
  catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-remove.jpg'})
    console.log((await page.locator('body').innerText()).slice(-640))
    throw error
  }finally{await browser.close()}
}
