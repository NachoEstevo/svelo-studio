// The portrait, the selection model and both exports stay on the device.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

async function check(page,mobile){
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    const url=new URL(r.url())
    if(url.protocol.startsWith('http')&&(r.method()!=='GET'||url.origin!==new URL(base).origin))errors.push(r.url())
  })
  const el=sel=>page.locator(sel)
  const settle=async()=>{
    await el('#cp-busy').waitFor({state:'hidden'})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
  }
  const run=async cmd=>{
    await el('#compose [data-cmd="'+cmd+'"]').first().click()
    await settle()
  }
  const names=()=>el('.cp-pick span').allTextContents()
  // The backdrop picker supplies sRGB hex. WebKit can default to the
  // canvas's own P3 primaries when sampling an Auto preview.
  const edge=()=>el('#cp-canvas').evaluate(c=>[...c.getContext('2d').getImageData(3,3,1,1,{colorSpace:'srgb'}).data])
  // Model probabilities in the distant background can leave fractional coverage.
  const checkEdge=async rgb=>{
    const actual=await edge()
    assert.equal(actual[3],255)
    assert.ok(rgb.every((n,i)=>Math.abs(n-actual[i])<=4),'Unexpected backdrop color '+actual)
  }
  const backdrop=el('[data-field=color]')
  page.setDefaultTimeout(15000)
  await page.goto(base+'?example=cutout')
  await el('#cp-demo').click()
  await backdrop.waitFor()
  await settle()
  assert.equal(new URL(page.url()).search,'')
  assert.deepEqual(await names(),['Daylight · Cutout','Backdrop'])
  await checkEdge([220,199,172])
  if(mobile){
    for(const [width,height] of [[568,320],[700,390],[844,390],[810,690],[390,844]]){
      await page.setViewportSize({width,height})
      await settle()
      const reachable=await el('[data-grip=rotate]').evaluate(handle=>{
        const r=handle.getBoundingClientRect()
        return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===handle
      })
      assert.ok(reachable,'Rotation handle obscured at '+width+' × '+height)
    }
  }
  if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/cutout-'+page.viewportSize().width+'.jpg',quality:91})

  await run('undo')
  assert.equal((await names()).length,1)
  assert.ok((await edge())[3]<=4)
  await run('brush')
  await run('backdrop')
  await backdrop.fill('#214455')
  await settle()
  await checkEdge([33,68,85])
  if(mobile)await run('layers')
  await el('.cp-pick').first().click()
  await run('export')
  await el('#cp-out [name=scope]').selectOption('selected')
  await el('#cp-out [name=edge]').selectOption('1080')
  const [file]=await Promise.all([page.waitForEvent('download'),el('#cp-out-save').click()])
  const bytes=await readFile(await file.path())
  const alpha=await page.evaluate(async input=>{
    const photo=await createImageBitmap(new Blob([Uint8Array.from(atob(input),c=>c.charCodeAt(0))]))
    const canvas=document.createElement('canvas')
    canvas.width=photo.width
    canvas.height=photo.height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(photo,0,0)
    photo.close()
    const read=(x,y)=>ctx.getImageData(x*canvas.width,y*canvas.height,1,1).data[3]
    return [read(.02,.02),read(.45,.49),read(.98,.02)]
  },bytes.toString('base64'))
  assert.ok(alpha[0]<=4&&alpha[1]>=251&&alpha[2]<=4,'Unexpected alpha '+alpha)
  await settle()
  await checkEdge([33,68,85])
  await run('develop')
  await el('#compose').waitFor({state:'detached'})
  await el('#compose-open').click()
  await el('.cp-matte').waitFor({state:'attached'})
  await settle()
  await checkEdge([33,68,85])
  assert.deepEqual(errors,[])
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    for(const width of [1440,390]){
      const mobile=width<760
      const page=await browser.newPage({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile})
      try{
        await check(page,mobile)
        console.log('PASS',engine,width,'People, color backdrop, cutout alpha, local restore')
      }catch(e){
        if(process.env.QA_DIR)await page.screenshot({path:process.env.QA_DIR+'/cutout-error.png'})
        throw e
      }finally{await page.close()}
    }
  }finally{await browser.close()}
}
