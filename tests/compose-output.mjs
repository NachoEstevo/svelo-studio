// All photos, folder writes and library records live in a disposable browser.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const markup=`<!doctype html><html lang="en"><meta charset="utf-8">
<link rel="stylesheet" href="/ui/studio.css">
<link rel="stylesheet" href="/ui/overlay.css">
<link rel="stylesheet" href="/ui/workspace.css">
<link rel="stylesheet" href="/ui/compose/studio.css">
<link rel="stylesheet" href="/ui/compose/output.css">
<canvas id="cp-canvas" hidden></canvas><dialog id="dialog"></dialog><div id="toast" hidden></div>`

async function setup(){
  const {exportDialog}=await import('/ui/compose/output.js')
  const {prepare,discardUnused}=await import('/ui/compose/media.js')
  const {openLibrary}=await import('/lib/library.js')
  const {createDocument,createLayer,addLayer}=await import('/lib/compose/document.js')
  const {createCompositor}=await import('/render/compose/index.js')
  const library=await openLibrary(()=>{},'compose-output-test')
  const photo=library.photos[0]
  const asset=await (await fetch('/assets/photos/1.jpg')).blob()
  const image=scale=>createLayer('image',{asset,width:2560,height:1707,scale})
  const doc=addLayer(createDocument(image(.8)),image(.2))
  const renderer=createCompositor(document.querySelector('#cp-canvas'))
  let task
  const state={
    doc,root:document,renderer,adds:0,
    ctx:{photo,library,gallery(){state.adds++},notify(message){state.message=message}},
    run(label,fn){
      const signal=new AbortController().signal
      task=fn(signal,n=>state.progress=n)
      return task
    }
  }
  window.delivery={
    state,open:()=>exportDialog(state),wait:()=>task,
    unchanged:()=>state.doc===doc&&state.ctx.photo===photo
  }
  const signal=new AbortController().signal
  const sources=new Map()
  await prepare(sources,doc,signal,true,640)
  const reduced=sources.get(asset).width
  renderer.draw(doc,sources,{width:640,height:427})
  discardUnused(sources)
  await prepare(sources,doc,signal,true)
  const full=sources.get(asset).width
  discardUnused(sources)
  await prepare(sources,doc,signal)
  state.sources=sources
  const stage=document.querySelector('#cp-canvas').getContext('2d')
  stage.fillStyle='red'
  stage.fillRect(0,0,640,427)
  return {reduced,full,photos:library.photos.length}
}

async function inspect(encoded){
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
  const img=await createImageBitmap(new Blob([bytes]))
  const {width,height}=img
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d')
  ctx.drawImage(img,0,0)
  const edge=[...ctx.getImageData(0,0,1,1).data]
  const center=ctx.getImageData(width/2,height/2,1,1).data[3]
  const quarter=ctx.getImageData(width/4,height/2,1,1).data[3]
  img.close()
  canvas.width=0
  return {width,height,edge,center,quarter}
}

async function exercise(page,engine){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.goto(origin+'/credits/')
  await page.setContent(markup)
  const {reduced,full,photos}=await page.evaluate(setup)
  assert.equal(full,2560)
  assert.equal(reduced,768)
  const open=()=>page.evaluate(()=>delivery.open())
  async function wait(){
    await page.locator('#dialog').waitFor({state:'hidden'})
    await page.evaluate(()=>delivery.wait())
  }
  const field=name=>page.locator('#cp-out [name='+name+']')
  const click=id=>page.locator('#cp-out-'+id).click()
  const fits=async()=>assert(await page.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
  async function download(expected,action){
    const [file]=await Promise.all([page.waitForEvent('download'),action()])
    assert.equal(file.suggestedFilename(),expected)
    await wait()
    const data=await readFile(await file.path())
    assert(data.length>200)
    return page.evaluate(inspect,data.toString('base64'))
  }

  await open()
  await fits()
  assert.equal(await page.innerText('#cp-out-size'),'2560 × 1707 px')
  assert.equal(await page.locator('#cp-out canvas').evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]),0)
  assert(await page.locator('#cp-out-jpeg').isHidden())
  await field('filename').fill('Print.jpg')
  await field('edge').selectOption('-1')
  await field('pixels').fill('2561')
  await click('save')
  assert(await page.locator('#dialog').isVisible())
  await field('pixels').fill('640')
  const rgba=await download('Print.png',()=>field('filename').press('Enter'))
  assert.deepEqual(rgba,{width:640,height:427,edge:[0,0,0,0],center:255,quarter:255})
  assert.equal(await page.evaluate(()=>delivery.state.adds),0)

  await open()
  const interior=()=>page.locator('#cp-out canvas').evaluate(c=>
    c.getContext('2d').getImageData(c.width*.25,c.height*.5,1,1).data[3])
  assert.equal(await interior(),255)
  await field('scope').selectOption('selected')
  assert.match(await field('filename').inputValue(),/-Layer$/)
  assert.equal(await interior(),0)
  await field('filename').fill('Subject')
  await field('scope').selectOption('all')
  assert.equal(await interior(),255)
  await field('scope').selectOption('selected')
  await field('edge').selectOption('1080')
  const layer=await download('Subject.png',()=>click('save'))
  assert.deepEqual(layer,{width:1080,height:720,edge:[0,0,0,0],center:255,quarter:0})
  assert(await page.evaluate(()=>delivery.unchanged()))

  await open()
  await field('filename').fill('Laguna')
  await field('format').selectOption('jpeg')
  await field('edge').selectOption('1080')
  assert.equal(await field('matte').inputValue(),'#ffffff')
  await field('matte').fill('#3dc6b4')
  await field('quality').press('ArrowRight')
  assert.equal(await page.innerText('#cp-out-quality'),'95%')
  assert.equal(await page.innerText('#cp-out-hex'),'#3DC6B4')
  const rgb=await download('Laguna.jpg',()=>click('save'))
  assert.equal(rgb.width,1080)
  assert.equal(rgb.height,720)
  assert(rgb.edge.every((v,i)=>Math.abs(v-[61,198,180,255][i])<=3))

  await page.setViewportSize({width:350,height:590})
  await open()
  await field('format').selectOption('jpeg')
  await field('edge').selectOption('-1')
  await field('pixels').fill('512')
  await field('filename').fill('Layered')
  await fits()
  await click('develop')
  await wait()
  const copy=await page.evaluate(()=>{
    const {ctx,adds,progress}=delivery.state
    const {width,height,name}=ctx.library.photos.at(-1)
    return {name,width,height,adds,progress,total:ctx.library.photos.length,unchanged:delivery.unchanged()}
  })
  assert.deepEqual(copy,{name:'Layered.jpg',width:512,height:341,adds:1,progress:1,total:photos+1,unchanged:true})

  if(engine==='chrome'){
    await page.evaluate(async()=>{
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('out',{create:true})
      await dir.getFileHandle('Copy.png',{create:true})
      window.showDirectoryPicker=async()=>{throw new DOMException('Cancelled','AbortError')}
    })
    await open()
    await field('filename').fill('Copy')
    await field('edge').selectOption('1080')
    await page.selectOption('#cp-out-destination','folder')
    await click('save')
    assert(await page.locator('#dialog').isVisible())
    assert(await page.locator('#cp-out-save').isEnabled())
    await page.evaluate(()=>{
      window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('out')
    })
    await click('save')
    await wait()
    assert(await page.evaluate(async()=>{
      const dir=await window.showDirectoryPicker()
      const size=async name=>(await (await dir.getFileHandle(name)).getFile()).size
      return (await size('Copy.png'))===0&&(await size('Copy (2).png'))>10000
    }))
  }

  await page.evaluate(()=>{
    const s=delivery.state
    s.doc={...s.doc,width:10000,height:10000}
    delivery.open()
  })
  await field('format').selectOption('jpeg')
  assert(await page.locator('#cp-out-develop').isDisabled())
  assert(await page.locator('#cp-out-save').isDisabled())
  await field('edge').selectOption('3840')
  assert(await page.locator('#cp-out-save').isEnabled())
  await page.click('#close')
  assert.deepEqual(errors,[])
}
async function studio(page){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin+'?sample=1',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>document.querySelector('#filename')?.textContent&&document.querySelector('#busy').hidden)
  const desktop=page.viewportSize()
  async function compactExport(actions){
    await page.setViewportSize({width:320,height:568})
    const dialog=page.locator('#dialog')
    const options=dialog.locator('.export-options')
    assert(await options.evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth))
    for(const id of actions){
      const button=dialog.locator('#'+id)
      assert(await button.evaluate(el=>{
        const rect=el.getBoundingClientRect()
        return rect.height>=40&&el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
      }),id+' should be accessible before scrolling')
    }
    await options.evaluate(el=>el.scrollTop=el.scrollHeight)
    assert(await dialog.evaluate(el=>el.scrollHeight<=el.clientHeight))
    await page.setViewportSize(desktop)
  }
  await page.click('#export')
  await compactExport(['download'])
  await page.click('#close')
  const active=await page.textContent('#filename')
  const photos=await page.locator('#photos .thumb').count()
  await page.click('#compose-open')
  await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden&&document.querySelector('#cp-count')?.textContent==='1')
  await page.click('#cp-layers [data-op=visible]')
  await page.click('#compose .cp-rail [data-cmd=text]')
  await page.click('#compose [data-cmd=export]')
  await compactExport(['cp-out-develop','cp-out-save'])
  await page.selectOption('#cp-out [name=format]','jpeg')
  await page.selectOption('#cp-out [name=edge]','1080')
  await page.fill('#cp-out [name=filename]','Motion')
  await page.click('#cp-out-develop')
  await page.waitForFunction(()=>document.querySelector('#cp-busy').hidden)
  assert.equal(await page.locator('#photos .thumb').count(),photos+1)
  assert.equal(await page.locator('#photos [title="Motion.jpg"]').count(),1)
  assert.equal(await page.textContent('#filename'),active)
  assert.equal(await page.innerText('#cp-count'),'2')
  await page.click('#compose [data-cmd=export]')
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-out-save')])
  assert(file.suggestedFilename().endsWith('-Compose.png'))
  assert.equal(await file.failure(),null)
  await page.click('#compose [data-cmd=develop]')
  await page.locator('#compose').waitFor({state:'hidden'})
  assert.equal(await page.innerText('#filename'),active)
  assert.deepEqual(errors,[])
}

const engines=process.argv.length>2?process.argv.slice(2):['chrome','webkit']
for(const engine of engines){
  const browser=await (engine==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch())
  try{
    await exercise(await browser.newPage(),engine)
    await studio(await browser.newPage())
    console.log(engine,browser.version(),'Compose export dialog passed')
  }finally{await browser.close()}
}
