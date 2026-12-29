import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {createPng16} from '../lib/png16.js'
import {readRow} from './read-png.js'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

const width=512,height=320
const original=new Uint16Array(width*height*4)
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const dot=(x-256)**2+(y-160)**2<21**2
  original.set(dot?[0,0,0,65535]:[12003+x*40,23643+y*64,48801,65535],4*(y*width+x))
}
const png=createPng16(width,height,'display-p3')
await png.write({x:0,y:0,w:width,h:height},original)
const buffer=Buffer.from(await (await png.finish()).arrayBuffer())

async function check(page,engine){
  page.setDefaultTimeout(16000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const cmd=id=>page.locator('#compose [data-cmd="'+id+'"]').first().click()
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#cp-busy')?.hidden)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  await page.goto(origin+'?sample=1')
  await page.waitForSelector('#hist')
  await page.setInputFiles('#files',{name:'speck.png',mimeType:'image/png',buffer})
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='speck.png'&&document.querySelector('#busy').hidden)
  await page.click('#compose-open')
  await ready()
  const center=()=>page.locator('#cp-canvas').evaluate(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[2])
  const baseline=await center()
  assert.ok(baseline<=2)
  await cmd('shape')
  await page.selectOption('[data-pref=shape]','ellipse')
  const b=await page.locator('#cp-canvas').boundingBox()
  await page.mouse.move(b.x+b.width*.443,b.y+b.height*.41)
  await page.mouse.down()
  await page.mouse.move(b.x+b.width*.557,b.y+b.height*.59,{steps:5})
  await page.mouse.up()
  await ready()
  await cmd('heal-selection')
  await ready()
  assert.equal(await page.locator('.cp-current .cp-pick span').textContent(),'Repair')
  assert.ok(await center()>160)
  await page.locator('.cp-current [data-op=visible]').click()
  await ready()
  assert.equal(await center(),baseline)
  await cmd('undo')
  await ready()
  await cmd('undo')
  await ready()
  assert.equal(await page.locator('.cp-layer').count(),1)
  assert.equal(await page.locator('.cp-current .cp-matte').count(),1)
  await cmd('redo')
  await ready()
  await cmd('export')
  await page.selectOption('#cp-out [name=format]','png16')
  await page.selectOption('#cp-out [name=colorSpace]','display-p3')
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-out-save')])
  const row=await readRow(new Blob([await readFile(await file.path())]),width,160,true)
  assert.deepEqual(row.slice(256*4,257*4),[22243,33883,48801,65535])
  assert.deepEqual(row.slice(0,40),Array.from(original.slice(width*160*4,width*160*4+40)))
  assert.deepEqual(errors,[])
  console.log('PASS',engine,'P3 object removal, visibility, undo, redo and exact 16-bit gradient')
}

async function photos(page,paths,irregular=false){
  return page.evaluate(async ({paths,irregular})=>{
    const {repair}=await import('/render/compose/heal-patch.js')
    let total=0,remaining=0,better=0,count=0
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
    for(const path of paths){
      const blob=await (await fetch(path)).blob()
      const image=await createImageBitmap(blob)
      const {width,height}=image
      canvas.width=width
      canvas.height=height
      ctx.drawImage(image,0,0)
      image.close()
      const ref=ctx.getImageData(0,0,width,height).data
      for(const [cx,cy] of [[.4,.23],[.6,.52],[.43,.78]]){
        const pixels=ref.slice(),mask=new Uint8ClampedArray(pixels.length)
        let before=0,after=0
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const u=x-width*cx,v=y-height*cy
          // A slanted stem with a wider, offset head and a concave shoulder.
          const d=irregular?Math.min((u-4)**2+(v+10)**2,
            (u+.32*v)**2+Math.max(0,Math.abs(v-4)-11)**2+39):u*u+v*v
          const i=4*(y*width+x)
          if(d<10**2)mask[i+3]=255
          if(d<8**2)for(let k=0;k<3;k++){
            pixels[i+k]=k===1?0:255
            before+=Math.abs(pixels[i+k]-ref[i+k])
          }
        }
        const frame={width,height,pixels,max:255}
        const patch=repair(frame,{...frame,pixels:mask})
        for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
          const p=4*(y*patch.width+x),i=4*((y+patch.y)*width+x+patch.x)
          const a=patch.pixels[p+3]/65535
          for(let k=0;k<3;k++)after+=Math.abs(ref[i+k]-(a*patch.pixels[p+k]/257+(1-a)*pixels[i+k]))
        }
        total+=before
        remaining+=after
        if(after<before)better++
        count++
      }
    }
    return {better,count,improvement:1-remaining/total}
  },{paths,irregular})
}

async function checkGeneration(page,cx,cy){
  const result=await page.evaluate(async({cx,cy})=>{
    const {repair}=await import('/render/compose/heal-patch.js')
    const width=320,height=240,max=65535
    const a=new Uint16Array(width*height*4),mask=new Uint8Array(a.length)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4
      a.set([8000+100*x,9000+200*y,46661+21*y,max],i)
      if((x-cx)**2+(y-cy)**2<38**2)mask[i+3]=255
    }
    const b=a.slice()
    for(let i=0;i<a.length;i+=4)if(mask[i+3]){
      a.set([max,0,max],i)
      b.set([0,max,0],i)
    }
    const fill=pixels=>repair({width,height,max,pixels},{width,height,max:255,pixels:mask},
      {margin:3,generate:true})
    const first=await fill(a),second=await fill(b)
    return {
      same:first.pixels.every((v,i)=>v===second.pixels[i]),
      deep:first.pixels.some((v,i)=>i%4!==3&&v%257!==0),
      transparent:first.pixels.every((v,i)=>first.pixels[(i&~3)+3]||!v),
    }
  },{cx,cy})
  assert.deepEqual(result,{same:true,deep:true,transparent:true})
}

async function corpus(page,dir,engine){
  assert.ok(origin.startsWith('http://127.0.0.1:'))
  const names=(await readdir(dir)).filter(name=>/^\d{12}\.jpg$/.test(name)).sort().slice(0,300)
  assert.ok(names.length)
  await page.route('**/repair-check/*',route=>{
    const i=Number(new URL(route.request().url()).pathname.split('/').pop())
    return route.fulfill({path:join(dir,names[i])})
  })
  const paths=names.map((_,i)=>'/repair-check/'+i)
  console.log(engine,'COCO',await photos(page,paths.slice(0,200)))
  if(paths.length>200)console.log(engine,'COCO irregular',await photos(page,paths.slice(200),true))
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  try{
    await check(page,engine)
    await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
    await checkGeneration(page,159,122)
    // Bottom-right selection leaves exactly seven pixels for margin,
    // feather and clean surroundings at native resolution.
    await checkGeneration(page,275,195)
    const result=await photos(page,Array.from({length:8},(_,i)=>'/assets/photos/'+(i+1)+'-small.jpg'))
    assert.ok(result.better>=23&&result.improvement>.74,JSON.stringify(result))
    console.log(engine,result)
    if(process.env.REPAIR_COCO)await corpus(page,process.env.REPAIR_COCO,engine)
  }catch(error){
    if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/'+engine+'-repair.jpg'})
    throw error
  }finally{await browser.close()}
}
