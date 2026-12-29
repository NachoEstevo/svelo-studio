// Optional full RAW round-trip. Pass a local RAW path as the first argument.
// Browser contexts and both downloaded project copies are disposable.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {openAsBlob} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {readRows} from './read-png.js'

if(!process.argv[2])throw Error('Run node tests/compose-document-raw.mjs path/to/photo.NEF')
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const site='http://127.0.0.1:'+Number(process.env.PORT||4173)
const raw=resolve(process.argv[2])
const safari=process.env.QA_ENGINE==='webkit'
const browser=safari?await webkit.launch():await chromium.launch({channel:'chrome'})
const dir=await mkdtemp(join(tmpdir(),'svelo-compose-raw-'))
const portable=join(dir,'develop.svelo'),layers=join(dir,'layers.svelo-compose')
const errors=[]
let page,session
async function load(){
  if(page)await page.close()
  page=await browser.newPage()
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('crash',()=>errors.push('page crashed'))
  await page.goto(site)
  await page.waitForFunction(()=>document.querySelector('#filename')?.textContent&&document.querySelector('#busy')?.hidden)
  if(!safari)session=await page.context().newCDPSession(page)
}
async function measure(label){
  const stats=await page.evaluate(async()=>({storedMiB:Math.round((await navigator.storage.estimate()).usage/1048576)}))
  if(session){
    // Main-thread JS and backing stores only. This excludes graphics,
    // caches in other processes and the RAW decoder workers.
    await session.send('HeapProfiler.collectGarbage')
    const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
    stats.heapMiB=Math.round(usedSize/1048576)
    stats.backingMiB=Math.round(backingStorageSize/1048576)
  }
  console.log(label,stats)
}
const selected=()=>page.waitForFunction(name=>document.querySelector('#filename').textContent===name&&document.querySelector('#busy').hidden,basename(raw))
const ready=()=>page.waitForSelector('#cp-busy',{state:'hidden'})
async function saved(){
  const status=page.locator('#cp-status')
  await page.waitForFunction(()=>['Saved locally','Save a copy'].includes(document.querySelector('#cp-status')?.textContent))
  assert.equal(await status.textContent(),'Saved locally',await status.getAttribute('title'))
}
const command=name=>page.locator('[data-cmd="'+name+'"]').first().click()
async function compose(){
  await page.click('#compose-open')
  await page.waitForSelector('#cp-board')
  await ready()
  await page.waitForFunction(()=>/^[0-9]+ × [0-9]+$/.test(document.querySelector('#cp-size')?.textContent))
  return page.textContent('#cp-size')
}
async function download(button,path){
  const [file]=await Promise.all([page.waitForEvent('download'),page.click(button)])
  await file.saveAs(path)
  return (await stat(path)).size
}
try{
  await load()
  await page.setInputFiles('#files',raw)
  await selected()
  await page.dispatchEvent('#project','click')
  const projectBytes=await download('#project-save',portable)
  assert.ok(projectBytes>(await stat(raw)).size)
  await load()
  await page.setInputFiles('#files',portable)
  await page.click('#project-restore')
  await selected()
  await measure('Restored RAW project')
  const start=Date.now()
  const size=await compose()
  console.log('Compose',size,Date.now()-start,'ms')
  await command('text')
  await page.fill('#cp-text','RAW round-trip')
  await saved()
  await measure('Edited layers')
  await command('file')
  const compositionBytes=await download('#cp-save-project',layers)
  await ready()
  console.log({projectBytes,compositionBytes})
  await page.fill('#cp-text','Updated')
  await page.setInputFiles('#cp-archive',layers)
  await page.click('#cp-replace')
  await ready()
  assert.equal(await page.inputValue('#cp-text'),'RAW round-trip')
  await command('undo')
  await ready()
  assert.equal(await page.inputValue('#cp-text'),'Updated')
  await saved()
  await measure('Restored layers and undo')
  await command('develop')
  await page.waitForSelector('#compose',{state:'detached'})
  await page.reload()
  await selected()
  assert.equal(await compose(),size)
  assert.equal(await page.inputValue('#cp-text'),'Updated')
  await measure('Reloaded')
  if(process.argv.includes('--linear')){
    const [width,height]=size.split(' × ').map(Number)
    const path=join(dir,'render.png')
    await command('export')
    await page.selectOption('#cp-out [name=format]','png16')
    await page.selectOption('#cp-out [name=colorSpace]','display-p3')
    const start=Date.now()
    const bytes=await download('#cp-out-save',path)
    const ms=Date.now()-start
    const rows=await readRows(await openAsBlob(path),width,[0,Math.floor(height/2),height-1],true)
    const codes=new Set()
    for(const row of rows.values())for(let i=0;i<row.length;i+=4)codes.add(row[i])
    assert.ok(codes.size>256,'The RAW fixture needs a wide range of red samples.')
    console.log('P3 PNG16 with type',{bytes,ms,distinctRedCodes:codes.size})
  }
  assert.deepEqual(errors,[])
  console.log('PASS',browser.version())
}catch(error){
  console.error(await page?.locator('#toast').textContent({timeout:1000}).catch(()=>''),errors)
  throw error
}finally{
  await browser.close()
  await rm(dir,{recursive:true,force:true})
}
