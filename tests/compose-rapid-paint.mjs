// Isolate the real 12 MP paint path from the speed of the test machine.
// Hold one PNG callback, then paint into the busy window with real input.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

async function check(page){
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const el=id=>page.locator('#cp-'+id)
  const key=k=>page.keyboard.press(k)
  const settle=async()=>{
    await el('busy').waitFor({state:'hidden'})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  }
  const open=async()=>{
    await page.click('#compose-open')
    await el('board').waitFor()
    await settle()
  }
  const command=async name=>{
    await page.locator('#compose [data-cmd="'+name+'"]').first().click()
    await settle()
  }
  page.setDefaultTimeout(15000)
  await page.goto(base+'?sample=1')
  await page.waitForFunction(()=>document.querySelector('#filename')?.textContent.includes('Fitz Roy')&&document.querySelector('#busy').hidden)
  await open()
  await page.click('.cp-project')
  await el('start-over').click()
  await el('width').fill('4000')
  await el('height').fill('3000')
  await el('apply-size').click()
  await settle()
  assert.equal(await el('board').getAttribute('data-tool'),'paint')
  const box=await el('canvas').boundingBox()
  const xy=(i,row=0)=>[box.x+box.width*(.14+i*.08),box.y+box.height*(.3+row*.16)]
  const tap=(i,row)=>page.mouse.click(...xy(i,row))
  const marks=async(row=0,png='')=>page.evaluate(async({row,png})=>{
    const canvas=png?document.createElement('canvas'):document.querySelector('#cp-canvas')
    const ctx=canvas.getContext('2d')
    if(png){
      const image=await createImageBitmap(new Blob([Uint8Array.from(atob(png),v=>v.charCodeAt(0))]))
      canvas.width=image.width
      canvas.height=image.height
      ctx.drawImage(image,0,0)
      image.close()
    }
    return Array.from({length:10},(_,i)=>
      ctx.getImageData(canvas.width*(.14+i*.08),canvas.height*(.3+row*.16),1,1).data[3]>180?'1':'0'
    ).join('')
  },{row,png})

  async function hold(i,row=0){
    await page.evaluate(()=>{
      const proto=HTMLCanvasElement.prototype,encode=proto.toBlob
      window.releasePaint=null
      window.paintCommitted=false
      const observer=new MutationObserver(()=>{
        window.paintCommitted=true
        observer.disconnect()
      })
      observer.observe(document.querySelector('#cp-layers'),{childList:true})
      proto.toBlob=function(callback,...args){
        if(this.width!==4000||this.height!==3000)return encode.call(this,callback,...args)
        proto.toBlob=encode
        return encode.call(this,blob=>{window.releasePaint=()=>callback(blob)},...args)
      }
    })
    await tap(i,row)
    await page.waitForFunction(()=>window.releasePaint)
    assert.ok(await el('busy').isVisible())
  }
  async function release(){await page.evaluate(()=>window.releasePaint())}

  await hold(0)
  assert.ok(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))))
  for(let i=1;i<10;i++){
    if(i%2)await page.touchscreen.tap(...xy(i))
    else await tap(i)
  }
  await page.keyboard.down('Alt')
  await tap(9)
  await page.keyboard.up('Alt')
  await release()
  await settle()
  assert.equal(await marks(),'1111111110')
  await command('undo')
  assert.equal(await marks(),'1111111111','Only the eraser should undo')
  await command('undo')
  assert.equal(await marks(),'1111111110','Each queued tap has its own history entry')
  await command('redo')
  assert.equal(await marks(),'1111111111')

  // Keep drawing after the previous stroke commits underneath this one.
  await hold(0,1)
  await page.mouse.move(...xy(2,1))
  await page.mouse.down()
  await page.mouse.move(...xy(4,1),{steps:3})
  await release()
  await page.waitForFunction(()=>window.paintCommitted)
  await page.mouse.move(...xy(7,1),{steps:4})
  await page.mouse.up()
  await settle()
  assert.equal(await marks(1),'1011111100')
  await command('undo')
  assert.equal(await marks(1),'1000000000')
  await command('redo')

  // Escape cancels a gesture in progress, preserving completed strokes.
  await hold(0,2)
  await page.mouse.move(...xy(1,2))
  await page.mouse.down()
  await page.mouse.move(...xy(3,2))
  await key('Escape')
  await page.mouse.up()
  await release()
  await settle()
  assert.equal(await marks(2),'1000000000')
  // An explicit stop drops outstanding work without changing prior pixels.
  await hold(1,2)
  await tap(2,2)
  await el('stop').click()
  await release()
  await settle()
  assert.equal(await marks(2),'1000000000')
  await hold(1,2)
  await tap(2,2)
  await key('Control+z')
  await release()
  await settle()
  assert.equal(await marks(2),'1100000000','Undo should wait for the latest stroke')

  // An export or workspace switch requested mid-write sees the last mark.
  await hold(2,2)
  await tap(3,2)
  await key('Control+e')
  await release()
  await page.locator('#cp-out [name=edge]').selectOption('1080')
  const [download]=await Promise.all([page.waitForEvent('download'),el('out-save').click()])
  const png=await readFile(await download.path())
  assert.equal(await marks(2,png.toString('base64')),'1111000000')
  await settle()
  await hold(4,2)
  await tap(5,2)
  await key('Shift+c')
  await release()
  await page.locator('#compose').waitFor({state:'detached'})
  await open()
  assert.equal(await marks(),'1111111111')
  assert.equal(await marks(1),'1011111100')
  assert.equal(await marks(2),'1111110000')
  assert.deepEqual(errors,[])
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    await check(await browser.newPage({viewport:{width:1440,height:900},hasTouch:true}))
    console.log('PASS',engine,'12 MP paint, buffered taps, drag, erase, cancel, history, export and reopen')
  }finally{await browser.close()}
}
