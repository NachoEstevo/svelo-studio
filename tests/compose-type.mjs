// Verify clipping through the real editor, including typing and stack changes.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

async function check(page,mobile){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  const el=s=>page.locator(s)
  const run=k=>el('#compose [data-cmd="'+k+'"]').first().click()
  const select=async name=>{
    if(mobile)await run('layers')
    await el('.cp-pick').filter({hasText:name}).first().click()
    if(mobile)await run('properties')
  }
  const settle=async()=>{
    await el('#cp-busy').waitFor({state:'hidden'})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
  }
  const names=()=>el('.cp-pick span').allTextContents()
  const sample=()=>page.evaluate(()=>{
    const c=document.querySelector('#cp-canvas'),ctx=c.getContext('2d')
    return Array.from(ctx.getImageData(5,5,1,1).data)
  })
  await page.goto(base+'?example=type')
  await el('#cp-demo').click()
  await el('#cp-text').waitFor()
  await settle()
  assert.deepEqual(await names(),['Fitz Roy · Type','WILD','Background'])
  // Auto can select P3. Compare the paper to its native canvas encoding.
  const paper=await page.evaluate(()=>{
    const {colorSpace}=document.querySelector('#cp-canvas').getContext('2d').getContextAttributes()
    const ref=document.createElement('canvas').getContext('2d',{colorSpace})
    ref.fillStyle='#f5f1e8'
    ref.fillRect(0,0,1,1)
    return Array.from(ref.getImageData(0,0,1,1).data)
  })
  assert.deepEqual(await sample(),paper)
  const clip=el('[data-cmd=clip]')
  assert.equal(await clip.getAttribute('aria-pressed'),'true')
  assert.ok(await el('[data-cmd=delete]').isDisabled())
  await run('export')
  const scope=el('#cp-out [name=scope]')
  await scope.selectOption('selected')
  assert.equal(await scope.locator('option:checked').textContent(),'Clipping pair only')
  await el('#cp-out [name=edge]').selectOption('1080')
  const [cutout]=await Promise.all([page.waitForEvent('download'),el('#cp-out-save').click()])
  assert.match(cutout.suggestedFilename(),/-Layer\.png$/)
  const png=await readFile(await cutout.path())
  const alpha=await page.evaluate(async bytes=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))]))
    const canvas=document.createElement('canvas')
    canvas.width=108
    canvas.height=72
    const ctx=canvas.getContext('2d')
    ctx.drawImage(bitmap,0,0,108,72)
    bitmap.close()
    const pixels=ctx.getImageData(0,0,108,72).data
    return [pixels[3],pixels.filter((v,i)=>i%4===3&&v>250).length]
  },png.toString('base64'))
  assert.equal(alpha[0],0)
  assert.ok(alpha[1]>300&&alpha[1]<4000,'Expected only the letters, without paper')
  assert.deepEqual(await sample(),paper)
  await run('replace-photo')
  const [picker]=await Promise.all([
    page.waitForEvent('filechooser'),el('#cp-add-menu [data-cmd=image]').click()
  ])
  await picker.setFiles({name:'Daylight.jpg',mimeType:'image/jpeg',buffer:await readFile(new URL('../assets/photos/portrait.jpg',import.meta.url))})
  await settle()
  assert.deepEqual(await names(),['Daylight','WILD','Background'])
  assert.equal(await clip.getAttribute('aria-pressed'),'true')
  await run('replace-photo')
  await el('#cp-add-menu [data-cmd=library]').click()
  await el('.cp-library button').filter({hasText:'Dunes.jpg'}).click()
  await settle()
  assert.deepEqual(await names(),['Dunes','WILD','Background'])
  assert.equal(await clip.getAttribute('aria-pressed'),'true')
  await run('undo')
  await settle()
  assert.deepEqual(await names(),['Daylight','WILD','Background'])
  await run('undo')
  await settle()
  assert.deepEqual(await names(),['Fitz Roy · Type','WILD','Background'])
  await el('#cp-text').fill('CLOUD')
  await el('#cp-text').press('Escape')
  if(mobile)await run('layers')
  await run('clip')
  await settle()
  assert.notDeepEqual(await sample(),paper)
  await select('Fitz Roy')
  if(mobile)await run('layers')
  await run('clip')
  await run('copy')
  await settle()
  assert.deepEqual(await names(),['Fitz Roy · Type copy','CLOUD copy','Fitz Roy · Type','CLOUD','Background'])
  await run('undo')
  await settle()
  if(mobile)await run('layers')
  await run('down')
  assert.deepEqual(await names(),['Background','Fitz Roy · Type','CLOUD'])
  await run('up')
  await select('CLOUD')
  const [download]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Control+s')])
  const file={name:download.suggestedFilename(),mimeType:'application/octet-stream',buffer:await readFile(await download.path())}
  await settle()
  await run('text')
  await el('#cp-archive').setInputFiles(file)
  await el('#cp-replace').click()
  await settle()
  assert.equal(await el('#cp-text').inputValue(),'CLOUD')
  assert.equal(await clip.getAttribute('aria-pressed'),'true')
  await select('Background')
  if(mobile)await run('layers')
  await el('.cp-current [data-op=visible]').click()
  await settle()
  assert.equal((await sample())[3],0)
  await run('develop')
  await el('#compose').waitFor({state:'detached'})
  await el('#compose-open').click()
  await el('.cp-layer').first().waitFor({state:'attached'})
  await settle()
  assert.deepEqual(await names(),['Fitz Roy · Type','CLOUD','Background'])
  assert.equal((await sample())[3],0)
  await select('CLOUD')
  assert.equal(await clip.getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    for(const mobile of [false,true]){
      const viewport=mobile?{width:390,height:844}:{width:1440,height:900}
      const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile})
      await check(page,mobile)
      console.log('PASS',engine,viewport.width,'clipping, reorder, alpha, undo, archive and local restore')
      await page.close()
    }
  }finally{await browser.close()}
}
