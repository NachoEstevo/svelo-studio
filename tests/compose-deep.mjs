// Browser integration with an isolated library. No pre-existing photos needed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {createPng16} from '../lib/png16.js'
import {readRow} from './read-png.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const width=2048,height=128
const samples=new Uint16Array(width*height*4)
for(let i=0;i<width*height;i++)samples.set([i*32,12345,45678,65535],4*i)
const png=createPng16(width,height,'display-p3')
await png.write({x:0,y:0,w:width,h:height},samples)
const buffer=Buffer.from(await (await png.finish()).arrayBuffer())

const browser=process.argv[2]==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'})
const page=await browser.newPage()
page.setDefaultTimeout(15000)
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
const cmd=id=>page.locator('#compose [data-cmd="'+id+'"]').first().click()
async function dialog(){
  await cmd('export')
  await page.selectOption('#cp-out [name=format]','png16')
  await page.selectOption('#cp-out [name=colorSpace]','display-p3')
}
async function save(){
  await dialog()
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-out-save')])
  assert.match(file.suggestedFilename(),/\.png$/)
  return readRow(new Blob([await readFile(await file.path())]),width,0,true)
}
try{
  await page.goto(origin)
  await page.waitForFunction(()=>document.querySelector('#filename')?.textContent&&document.querySelector('#busy').hidden)
  await page.setInputFiles('#files',{name:'precision.png',mimeType:'image/png',buffer})
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='precision.png'&&document.querySelector('#busy').hidden)
  await page.click('#compose-open')
  await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden&&document.querySelector('#cp-count')?.textContent==='1')
  assert.deepEqual(await save(),Array.from(samples.subarray(0,width*4)))
  await cmd('fill')
  await page.locator('#cp-opacity').evaluate(el=>{
    el.value='50'
    for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
  })
  const blended=await save()
  const levels=new Set(blended.filter((_,i)=>i%4===0)).size
  assert.ok(levels>1600)
  assert.notEqual(blended[1],12345)
  await dialog()
  await page.fill('#cp-out [name=filename]','Linear')
  await page.click('#cp-out-develop')
  await page.waitForSelector('#photos [title="Linear.png"]',{state:'attached'})
  await cmd('text')
  await dialog()
  assert.ok(await page.isDisabled('#cp-out-save'))
  assert.ok(await page.isDisabled('#cp-out-develop'))
  assert.match(await page.innerText('#cp-out-error'),/text layers/)
  await page.selectOption('#cp-out [name=format]','png')
  assert.ok(await page.isEnabled('#cp-out-save'))
  // Browser-native decoding is reserved for lower-depth inputs and masks.
  const mixed=await page.evaluate(async()=>{
    const {exportDeep}=await import('/render/compose/deep.js')
    const {decodePng16}=await import('/lib/png-input.js')
    const {createLayer,createDocument}=await import('/lib/compose/document.js')
    const asset=await (await fetch('/assets/photos/1-small.jpg')).blob()
    const canvas=document.createElement('canvas')
    canvas.width=2
    canvas.height=1
    canvas.getContext('2d').fillRect(0,0,1,1)
    const mask=await new Promise(resolve=>canvas.toBlob(resolve))
    const doc=createDocument(createLayer('image',{asset,mask,width:350,height:233}))
    const blob=await exportDeep(doc)
    const {raw16}=await decodePng16(new Uint8Array(await blob.arrayBuffer()))
    const controller=new AbortController()
    const cancelled=await exportDeep(doc,{signal:controller.signal,onProgress:()=>controller.abort()})
      .then(()=>false,error=>error.name==='AbortError')
    return [raw16[3],raw16.at(-1),cancelled]
  })
  assert.deepEqual(mixed,[65535,0,true])
  assert.deepEqual(errors,[])
  console.log(browser.version(),'Develop → Compose → P3 PNG16 passed, blended red levels:',levels)
}finally{
  await browser.close()
}
