// Run against a local server with PORT and PLAYWRIGHT set as in compose-ui.mjs.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {typefaces} from '../lib/compose/fonts.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+(process.env.PORT||4173)
const words='¡Mañana, café!'

async function open(browser){
  const page=await browser.newPage({viewport:{width:1440,height:940}})
  const requests=[],errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().includes('/assets/fonts/compose/'))requests.push(r.url())})
  const command=id=>page.locator('[data-cmd="'+id+'"]').first().click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
  const font=page.getByLabel('Typeface',{exact:true})
  const download=async button=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.click(button)])
    await ready()
    return readFile(await file.path())
  }
  async function exported(){
    await command('export')
    await page.selectOption('#cp-out [name=scope]','selected')
    await page.selectOption('#cp-out [name=edge]','-1')
    await page.fill('#cp-out [name=pixels]','720')
    return download('#cp-out-save')
  }
  await page.goto(origin+'/?sample=1')
  await page.click('#compose-open')
  await ready()
  assert.deepEqual(requests,[])
  return {page,command,ready,font,download,exported,requests,errors}
}

async function exercise(browser){
  const {page,command,ready,font,download,exported,requests,errors}=await open(browser)
  await command('text')
  await page.fill('#cp-text',words)
  await page.press('#cp-text','Escape')
  assert.deepEqual(requests,[])
  const original=await exported()
  await page.route('**/fonts/compose/oswald.woff2',route=>route.abort(),{times:1})
  await font.selectOption('Oswald')
  await ready()
  assert.equal(await font.inputValue(),'DM Sans')
  requests.length=0
  for(const [name,[low,high]] of typefaces){
    const before=requests.length
    await font.selectOption(name)
    await ready()
    assert.equal(await font.inputValue(),name)
    assert.equal(requests.length,before+1)
    const rendered=await page.evaluate(({name,low,high,words})=>{
      const canvas=document.createElement('canvas')
      canvas.width=620
      const c=canvas.getContext('2d')
      function draw(family,weight){
        c.clearRect(0,0,620,150)
        c.font=weight+' 58px "'+family+'", sans-serif'
        c.fillText(words,4,90)
        return canvas.toDataURL()
      }
      const sample=draw(name,high)
      return [...document.fonts].some(f=>f.family.replaceAll('"','')===name&&f.status==='loaded')&&
        sample!==draw('Missing face',high)&&sample!==draw(name,low)
    },{name,low,high,words})
    assert.ok(rendered,name)
  }
  await command('undo')
  await ready()
  assert.equal(await font.inputValue(),'Caveat')
  await command('redo')
  await ready()
  assert.equal(await font.inputValue(),'Dancing Script')
  const styled=await exported()
  assert.ok(!styled.equals(original))
  await command('file')
  const buffer=await download('#cp-save-project')
  assert.deepEqual(errors,[])
  await page.close()

  const cold=await open(browser)
  await cold.page.setInputFiles('#cp-archive',{name:'type.svelo-compose',mimeType:'application/octet-stream',buffer})
  await cold.font.waitFor()
  await cold.ready()
  assert.equal(await cold.font.inputValue(),'Dancing Script')
  assert.equal(await cold.page.inputValue('#cp-text'),words)
  assert.deepEqual(cold.requests,[origin+'/assets/fonts/compose/dancingscript.woff2'])
  assert.ok(styled.equals(await cold.exported()),'Saved composition changed the text export')
  assert.deepEqual(cold.errors,[])
}

for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    await exercise(browser)
    console.log('PASS',name,'lazy fonts, recovery, weights, history, cold archive and identical PNG')
  }finally{await browser.close()}
}
