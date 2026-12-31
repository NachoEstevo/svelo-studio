// Run against the source server: PORT=4173 node tests/patch-find.mjs [chrome|webkit]
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)
const wires=[[144,224],[392,392]]

function sky(lines){
  const c=document.createElement('canvas')
  c.width=1024
  c.height=640
  const ctx=c.getContext('2d'),gradient=ctx.createLinearGradient(0,0,0,c.height)
  gradient.addColorStop(0,'#8fcbed')
  gradient.addColorStop(1,'#eaf6fc')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,c.width,c.height)
  ctx.lineWidth=2
  ctx.strokeStyle='#232d34'
  for(const [left,right] of lines){
    ctx.beginPath()
    ctx.moveTo(0,left)
    ctx.lineTo(c.width,right)
    ctx.stroke()
  }
  return c.toDataURL().split(',')[1]
}

// Measure each wire independently in the rendered photo, away from endpoints.
// The review overlay and repair pins are separate DOM elements.
async function contrast(lines){
  await new Promise(requestAnimationFrame)
  await new Promise(requestAnimationFrame)
  const c=document.createElement('canvas')
  c.width=1024
  c.height=640
  const ctx=c.getContext('2d')
  ctx.drawImage(document.querySelector('#preview'),0,0,c.width,c.height)
  const pixels=ctx.getImageData(0,0,c.width,c.height).data
  const green=(x,y)=>pixels[4*(y*c.width+x)+1]
  return lines.map(([left,right])=>{
    let sum=0
    for(let x=128;x<896;x++){
      const y=Math.floor(left+(right-left)*(x+.5)/c.width)
      sum+=(green(x,y-10)+green(x,y+10))/2-Math.min(green(x,y-1),green(x,y),green(x,y+1))
    }
    return Math.round(sum/768)
  })
}

async function exercise(page,touch=false){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  const loc=s=>page.locator(s),click=s=>loc(s).click()
  const boxes=loc('#wire-review input[type=checkbox]')
  const marks=loc('#optical-overlay .wire-candidate')
  const numbers=loc('#optical-overlay .wire-number')
  const toggleFirst=()=>touch?numbers.first().tap():numbers.first().click()
  async function review(){
    await click('#find-wires')
    await boxes.first().waitFor()
    assert.equal(await boxes.count(),2)
    assert.equal(await loc('#wire-review input:checked').count(),2)
    assert.equal(await marks.count(),2)
  }
  await page.goto(origin)
  await loc('#open-photos').waitFor()
  const buffer=Buffer.from(await page.evaluate(sky,wires),'base64')
  await loc('#files').setInputFiles({name:'Sky wires.png',mimeType:'image/png',buffer})
  await loc('#hist').waitFor()
  await click('#open-retouch')
  await click('#patch-tool')
  const before=await page.evaluate(contrast,wires)
  assert.ok(before.every(n=>n>80),'Expected two dark wires: '+before)
  await review()
  assert.equal(await numbers.count(),2)
  const rect=await numbers.first().boundingBox()
  assert.ok(rect.width>=24&&rect.height>=24)
  await toggleFirst()
  assert.ok(!await boxes.first().isChecked())
  assert.equal(await marks.count(),1)
  assert.equal(await loc('#wire-apply').textContent(),'Apply (1)')
  assert.ok(await numbers.first().evaluate(el=>el.classList.contains('wire-off')))
  assert.deepEqual(await numbers.first().boundingBox(),rect)
  await toggleFirst()
  assert.ok(await boxes.first().isChecked())
  assert.equal(await marks.count(),2)
  if(!touch){
    await boxes.first().press('Space')
    assert.equal(await marks.count(),1)
    await boxes.first().press('Space')
    assert.equal(await marks.count(),2)
  }
  assert.ok(await loc('#undo').isDisabled())
  await click('#wire-preview')
  assert.equal(await marks.count(),0)
  assert.equal(await numbers.count(),0)
  assert.equal(await loc('#wire-preview').getAttribute('aria-pressed'),'true')
  assert.ok((await page.evaluate(contrast,wires)).every((v,i)=>Math.abs(v)<before[i]*.25))
  assert.ok(await loc('#undo').isDisabled())
  await click('#wire-paths')
  assert.equal(await marks.count(),2)
  assert.deepEqual(await page.evaluate(contrast,wires),before)
  await click('#wire-none')
  assert.equal(await marks.count(),0)
  assert.equal(await numbers.count(),2)
  assert.ok(await loc('#wire-apply').isDisabled())
  await toggleFirst()
  assert.equal(await marks.count(),1)
  await click('#wire-preview')
  const partial=await page.evaluate(contrast,wires)
  assert.equal(partial.filter((v,i)=>Math.abs(v)<before[i]*.25).length,1)
  await click('#wire-cancel')
  await loc('#find-wires').waitFor()
  assert.equal(await marks.count(),0)
  assert.equal(await numbers.count(),0)
  assert.equal(await loc('#repair-select').count(),0)
  assert.ok(await loc('#undo').isDisabled())
  assert.deepEqual(await page.evaluate(contrast,wires),before)
  await review()
  await boxes.first().click()
  assert.equal(await marks.count(),1)
  assert.ok(await numbers.first().evaluate(el=>el.classList.contains('wire-off')))
  await click('#wire-all')
  assert.equal(await marks.count(),2)
  await click('#wire-preview')
  const preview=await page.evaluate(contrast,wires)
  await click('#wire-apply')
  await loc('#repair-select').waitFor()
  assert.equal(await loc('#repair-select option:not([value="-1"])').count(),2)
  assert.equal(await marks.count(),0)
  const after=await page.evaluate(contrast,wires)
  assert.deepEqual(after,preview)
  assert.ok(after.every((n,i)=>Math.abs(n)<before[i]*.25),'Residual wire contrast: '+after)
  if(touch){
    assert.deepEqual(errors,[])
    return {before,after}
  }
  await click('#find-wires')
  await loc('#wire-review').waitFor({state:'detached'})
  assert.equal(await loc('#repair-select option:not([value="-1"])').count(),2)
  await click('#undo')
  await loc('#repair-select').waitFor({state:'detached'})
  assert.ok(await loc('#undo').isDisabled())
  assert.deepEqual(await page.evaluate(contrast,wires),before)
  await review()
  await page.keyboard.press('Escape')
  await loc('#wire-review').waitFor({state:'detached'})
  assert.ok(await loc('#find-wires').evaluate(el=>document.activeElement===el))
  assert.ok(await page.evaluate(async()=>{
    const {findWires}=await import('/lib/find-wires.js')
    const {validPatch}=await import('/lib/patch.js')
    const width=512,height=256,raw16=new Uint16Array(width*height*4).fill(65535)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const offset=4*(y*width+x)
      raw16.fill(y===124||y===125?400:18000,offset,offset+3)
    }
    const photo={width,height,raw16,scene:{headroom:2}}
    const controller=new AbortController()
    const pending=findWires(photo,{signal:controller.signal})
    controller.abort()
    try{await pending;return false}catch(e){if(e.name!=='AbortError')throw e}
    const lines=await findWires(photo)
    return lines.length===1&&validPatch(lines[0])&&raw16.length===4*width*height&&
      Math.abs(lines[0].y*height-125)<1&&raw16[0]===18000
  }))
  assert.deepEqual(errors,[])
  return {before,after}
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1040}})
    console.log(name,'Find wires passed',await exercise(page))
    await page.close()
    const mobile=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
    console.log(name,'Find wires touch passed',await exercise(mobile,true))
  }finally{await browser.close()}
}
