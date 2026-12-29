import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+(process.env.PORT||4173)+'/'

async function render(bench){
  const {createCompositor}=await import('/render/compose/index.js')
  const {createLayer}=await import('/lib/compose/document-layer.js')
  const colorSpace='display-p3',red=[255,38,51,255],green=[51,255,26,255]
  const canvas=()=>document.createElement('canvas')
  const blob=c=>new Promise(resolve=>c.toBlob(resolve))
  const source=canvas(),size={width:384,height:256}
  Object.assign(source,size)
  const ink=source.getContext('2d',{colorSpace})
  ink.fillStyle='color(display-p3 1 .15 .2)'
  ink.fillRect(0,0,384,128)
  ink.fillStyle='color(display-p3 .2 1 .1)'
  ink.fillRect(0,128,384,128)
  const asset=await blob(source)
  const matte=canvas()
  Object.assign(matte,size)
  const alpha=matte.getContext('2d')
  alpha.fillStyle='#ffffff80'
  alpha.fillRect(0,0,384,256)
  const mask=await blob(matte)
  const sources=new Map([[asset,await createImageBitmap(asset)],[mask,await createImageBitmap(mask)]])
  const image=options=>createLayer('image',{...size,asset,...options})
  const adjustment=options=>createLayer('adjustment',{...size,...options})
  const photo=image(),stage=canvas(),api=createCompositor(stage,{colorSpace})
  if(api.colorSpace!==colorSpace)throw Error('Native P3 unavailable')
  let count=0
  function compare(name,pixel,expected,tolerance=3){
    if(expected.some((v,i)=>Math.abs(pixel[i]-v)>tolerance))throw Error(name+' '+pixel+' expected '+expected)
    count++
  }
  function read(c,x=96,y=64){
    return c.getContext('2d').getImageData(x,y,1,1,{colorSpace}).data
  }
  function check(name,layers,expected=red,x=96,y=64){
    api.draw({...size,layers,activeId:layers.at(-1).id},sources)
    compare(name,read(stage,x,y),expected)
  }
  check('Native P3',[photo])
  check('sRGB fill converts to P3',[createLayer('fill',{...size,color:'#ff0000'})],[234,51,35,255])
  check('Blur',[image({blur:4})])
  check('Blur orientation',[image({blur:4})],green,96,192)
  check('Saturation uses P3 luma',[image({saturation:-100})],[89,89,89,255])
  check('Adjustment',[photo,adjustment({brightness:-10})],[230,34,46,255])
  check('Masked adjustment',[photo,adjustment({brightness:-10,mask})],[242,36,49,255])
  check('New grade, same backdrop',[photo,adjustment({brightness:-20})],[204,30,41,255])
  const flipped=image({flipY:true})
  check('Changed backdrop',[flipped,adjustment({brightness:-20})],[41,204,21,255])
  check('Grade photo',[image({brightness:-10})],[230,34,46,255])
  check('New grade, same texture',[image({brightness:-20})],[204,30,41,255])
  check('Changed transform',[image({flipY:true,brightness:-20})],[41,204,21,255])
  check('Apply mask after grading',[image({flipY:true,brightness:-20,mask})],[41,204,21,128])
  check('Soft mask and blur',[image({mask,blur:4})],[255,38,51,128])
  const group={id:'outer',name:'Outer',visible:true,blend:'source-over',opacity:1,
    mask:{shape:'ellipse',x:192,y:128,width:384,height:256,rotation:0,feather:.05,invert:false}}
  const folders=[group,{id:'nested',name:'Inner',visible:true,blend:'source-over',opacity:1}]
  const grouped=image({folders,mask,blur:3})
  const spot=createLayer('fill',{width:8,height:8})
  check('Nested masked groups',[grouped,spot],[255,38,51,128])
  check('Cached group',[grouped,createLayer('fill',{width:12,height:12})],[255,38,51,128])
  check('Outside group mask',[grouped,spot],[0,0,0,0],18,15)
  const base=createLayer('fill',{...size,color:'#ffffff',mask})
  check('Source atop',[base,image({clipTo:base.id})],[255,38,51,128])
  check('Blended clip',[base,image({clipTo:base.id,blend:'multiply'})],[255,38,51,128])
  const standard=canvas(),narrow=createCompositor(standard)
  const doc={...size,layers:[photo]}
  narrow.draw(doc,sources)
  compare('Standard preview',read(standard),[234,51,49,255])
  for(const type of ['image/png','image/jpeg']){
    const encoded=await api.exportImage(doc,sources,{type})
    const decoded=await createImageBitmap(encoded)
    ink.drawImage(decoded,0,0)
    decoded.close()
    compare(type+' stays sRGB',read(source),[234,51,49,255],5)
  }
  const locked=canvas()
  locked.getContext('2d',{colorSpace:'srgb'})
  const fallback=createCompositor(locked,{colorSpace})
  fallback.draw(doc,sources)
  if(fallback.colorSpace!=='srgb')throw Error('Misreported sRGB canvas')
  compare('Fallback',read(locked),[234,51,49,255])
  fallback.dispose()

  const results=[]
  if(bench){
    const width=1536,height=1024
    const jpg=await (await fetch('/assets/photos/1.jpg')).blob()
    const photo=await createImageBitmap(jpg)
    source.width=photo.width
    source.height=photo.height
    ink.drawImage(photo,0,0)
    ink.fillStyle='color(display-p3 1 .15 .2)'
    ink.fillRect(0,0,50,50)
    const wide=await blob(source)
    const dimensions={width:photo.width,height:photo.height,scale:width/photo.width,x:768,y:512}
    sources.set(jpg,photo)
    sources.set(wide,await createImageBitmap(wide))
    const background=image({...dimensions,asset:jpg})
    const middle=image({...dimensions,asset:wide,opacity:.6,blend:'soft-light'})
    const top=image({...dimensions,asset:wide})
    matte.width=width
    matte.height=height
    sources.get(mask).close()
    sources.set(mask,matte)
    for(const operation of ['move','mask drag','blur + mask','brightness','adjustment']){
      for(const [screen,renderer] of [[standard,narrow],[stage,api]]){
        const times=[],periods=[]
        let last
        alpha.fillStyle='white'
        alpha.fillRect(0,0,width,height)
        for(let i=0;i<30;i++){
          await new Promise(resolve=>requestAnimationFrame(resolve))
          if(operation==='mask drag')alpha.clearRect(i*20,360,38,38)
          const active=operation==='adjustment'?adjustment({brightness:-i-1}):
            operation==='brightness'?image({...top,brightness:-i-1}):
            operation==='mask drag'?image({...top,mask}):
            image({...top,x:768+i,rotation:i/4,...(operation==='move'?{}:{blur:3,mask})})
          const scene={width,height,layers:[background,middle,active],activeId:active.id}
          const start=performance.now()
          renderer.draw(scene,sources)
          screen.getContext('2d').getImageData(750,500,1,1)
          if(i>=10){
            times.push(performance.now()-start)
            periods.push(start-last)
          }
          last=start
        }
        times.sort((a,b)=>a-b)
        periods.sort((a,b)=>a-b)
        results.push([operation,renderer.colorSpace,times[10].toFixed(1),times[18].toFixed(1),periods[10].toFixed(1)])
      }
    }
  }
  narrow.dispose()
  api.dispose()
  for(const bitmap of sources.values())bitmap.close?.()
  return {count,results}
}

async function editor(page){
  const settle=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  }
  const preview=async value=>{
    await page.locator('#preview-space').evaluate((select,value)=>{
      select.value=value
      select.dispatchEvent(new Event('change',{bubbles:true}))
    },value)
  }
  const sample=async(expected,space='display-p3')=>{
    await settle()
    const pixel=await page.locator('#cp-canvas').evaluate(c=>{
      const ctx=c.getContext('2d')
      return {space:ctx.getContextAttributes().colorSpace,bytes:Array.from(ctx.getImageData(c.width/2,c.height/2,1,1).data)}
    })
    assert.equal(pixel.space,space)
    assert.ok(expected.every((v,i)=>Math.abs(v-pixel.bytes[i])<=3),JSON.stringify(pixel))
    assert.equal(await page.locator('#cp-space').textContent(),space==='srgb'?'sRGB':'P3')
  }
  await page.goto(base+'?sample=1')
  await page.waitForSelector('#hist')
  await preview('display-p3')
  await page.click('#compose-open')
  await settle()
  await page.evaluate(async()=>{
    // Larger than the working edge. Exercise the real preview resampler.
    const c=document.createElement('canvas')
    c.width=3100
    c.height=1100
    const ctx=c.getContext('2d',{colorSpace:'display-p3'})
    ctx.fillStyle='color(display-p3 1 .15 .2)'
    ctx.fillRect(0,0,c.width,c.height)
    const file=new File([await new Promise(r=>c.toBlob(r))],'Saturated.png',{type:'image/png'})
    const dt=new DataTransfer()
    dt.items.add(file)
    document.activeElement.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:dt}))
  })
  await page.locator('.cp-pick').filter({hasText:'Saturated'}).waitFor()
  await sample([255,38,51])
  await page.locator('#cp-inspector [data-field=brightness]').evaluate(input=>{
    input.value=-10
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  await sample([230,34,46])
  await page.keyboard.press('Control+z')
  await sample([255,38,51])
  await page.selectOption('#cp-preview-space','srgb')
  await sample([255,0,33],'srgb')
  await page.selectOption('#cp-preview-space','display-p3')
  assert.equal(await page.inputValue('#preview-space'),'display-p3')
  await page.locator('#cp-board').focus()
  await sample([255,38,51])
  await page.keyboard.press('i')
  await page.locator('#cp-canvas').hover()
  await page.waitForSelector('.cp-swatch:visible')
  const hex=await page.locator('.cp-swatch').textContent()
  assert.match(hex,/^#FF00(20|21|22)$/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+c')
  await page.waitForSelector('#compose',{state:'detached'})
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.goto(base+'render/compose/index.js')
    const {count,results}=await page.evaluate(render,process.argv.includes('--bench'))
    console.log('PASS',engine,browser.version(),count,'P3 pixel checks')
    if(results.length)console.table(results.map(([operation,space,median,p95,interval])=>({operation,space,median,p95,interval})))
    await editor(page)
    assert.deepEqual(errors,[])
    console.log('PASS',engine,'live P3 placement, grade, undo, display switch and picker')
  }finally{await browser.close()}
}
