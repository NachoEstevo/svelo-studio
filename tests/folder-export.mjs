// The picker hands back a real, isolated browser directory. No host file access.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  p.setDefaultTimeout(30000)
  await p.addInitScript(()=>{window.showDirectoryPicker=async opts=>{
   if(opts.mode!=='readwrite')throw Error('Wrong mode')
   if(window.cancelOnce){window.cancelOnce=false;throw new DOMException('Closed','AbortError')}
   return (await navigator.storage.getDirectory()).getDirectoryHandle('shoot',{create:true})
  };window.cancelOnce=true})
  await p.goto('http://127.0.0.1:'+(process.env.PORT||4173)+'/?sample=1')
  await p.waitForSelector('#preview')
  await p.click('#export')
  await p.selectOption('#edge','1080')
  await p.selectOption('#destination','folder')
  await p.click('#download')
  await p.click('#download')
  await p.waitForSelector('#export-form',{state:'hidden'})
  await p.click('#library')
  for(let i=0;i<2;i++)await p.locator('.library-check input').nth(i).check()
  await p.click('#library-export')
  await p.selectOption('#batch-destination','folder')
  await p.selectOption('#batch-edge','1080')
  await p.click('#batch-start')
  await p.waitForFunction(()=>!document.querySelector('#batch-close')?.disabled&&document.querySelector('#batch-summary'))
  assert.equal(await p.locator('#batch-summary').innerText(),'2 of 2 saved')
  const files=await p.evaluate(async()=>{
  const dir=await navigator.storage.getDirectory(),out=[]
  for await(const [name,f] of (await dir.getDirectoryHandle('shoot')).entries()) {
   const file=await f.getFile(), img=await createImageBitmap(file)
   out.push([name,file.size,img.width,img.height])
  }
  return out})
  console.log(files)
  assert.deepEqual(errors,[])
  assert.equal(files.length,3)
  assert.ok(files.every(([,size,w,h])=>size>0&&Math.max(w,h)===1080))
  assert.ok(files.some(([name])=>name.includes(' (2)')))
}finally{await browser.close()}
