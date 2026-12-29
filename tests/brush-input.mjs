// Optional browser input check. Each invocation creates a fresh library in
// an isolated Playwright profile. Instrument only this temporary page.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function seed() {
  const {openLibrary}=await import('/lib/library.js')
  const {defaults,newEdits,record}=await import('/lib/settings.js')
  const {newMask}=await import('/lib/geo.js')
  const library=await openLibrary()
  try{
    const photo=library.photos[0],s=defaults(),mask=newMask('brush',s.crop)
    s.masks=[mask]
    mask.exposure=.6
    photo.data=newEdits(photo.id)
    for(let i=0;i<80;i++){
      const points=Array.from({length:57},(_,n)=>[.12+n/75,.08+(i*19%83)/100+.043*Math.sin(n*.1+i),.75+.25*Math.cos(n*.12)])
      mask.strokes.push({size:2+i%6,feather:35+i%42,flow:59+i%42,mode:i%3?'add':'erase',points})
      record(photo.data,s,'Stroke '+i)
    }
    if(!await library.save(photo))throw Error('Unable to prepare brush fixture')
  }finally{library.dispose()}
}

// Pair trusted pointer dispatch with the next preview draw. One display
// frame can consume several mouse events, so keep first and latest times.
function observe() {
  const canvas=document.querySelector('#preview')
  const gl=canvas.getContext('webgl2')
  const draw=gl.drawArrays.bind(gl),bind=gl.bindFramebuffer.bind(gl)
  let target=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
  gl.bindFramebuffer=(type,buffer)=>{
    if(type!==gl.READ_FRAMEBUFFER)target=buffer
    bind(type,buffer)
  }
  const trace=window.brushTrace={pixels:[canvas.width,canvas.height],events:0,frames:[]}
  let first,last,down
  function mark(e){
    if(!e.isTrusted||e.buttons!==1)return
    trace.events++
    last=performance.now()
    first??=last
    if(e.type==='pointerdown')down=true
  }
  window.addEventListener('pointerdown',mark,true)
  window.addEventListener('pointermove',mark,true)
  gl.drawArrays=(...args)=>{
    const screen=first!=null&&!target
    const t=performance.now()
    draw(...args)
    if(!screen)return
    trace.frames.push({first:t-first,last:t-last,down:!!down})
    first=last=down=null
  }
}

const medianAnd95=values=>{
  values.sort((a,b)=>a-b)
  return [.5,.95].map(q=>Number(values[Math.floor(values.length*q)].toFixed(2)))
}

for(const browserName of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=browserName==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1440,height:940}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin+'/tests/mask-corpus.html')
    await page.evaluate(seed)
    await page.goto(origin+'?sample=1')
    await page.locator('#hist').waitFor()
    await page.locator('#masks').click()
    await page.locator('#brush-tip').waitFor({state:'attached'})
    await page.waitForTimeout(750)
    await page.evaluate(observe)
    const {x,y,width,height}=await page.locator('#surface').boundingBox()
    for(let j=0;j<3;j++){
      await page.mouse.move(x+.2*width,y+(.25+.15*j)*height)
      await page.mouse.down()
      for(let i=1;i<=56;i++){
        // A raw protocol burst can fit a whole stroke into one WebKit frame.
        await page.waitForTimeout(9)
        await page.mouse.move(x+(.2+.6*i/56)*width,y+(.25+.15*j+.03*Math.sin(i*.18))*height)
      }
      await page.mouse.up()
      // Include idle thumbnail rendering between separate strokes.
      await page.waitForTimeout(650)
    }
    const {pixels,events,frames}=await page.evaluate(()=>window.brushTrace)
    assert.deepEqual(errors,[])
    const moves=frames.filter(f=>!f.down),starts=frames.filter(f=>f.down)
    assert.equal(starts.length,3)
    assert.ok(moves.length>10)
    console.log(browserName,browser.version(),{pixels,events,draws:frames.length,
      firstMs:medianAnd95(moves.map(f=>f.first)),latestMs:medianAnd95(moves.map(f=>f.last)),
      startMs:starts.map(f=>Number(f.first.toFixed(2)))})
    await page.locator('#storage-warning[aria-busy="false"]').waitFor({state:'attached'})
    await page.reload()
    await page.locator('#hist').waitFor()
    await page.locator('#masks').click()
    await page.locator('#brush-tip').waitFor({state:'attached'})
    assert.equal(await page.evaluate(async()=>{
      const {openLibrary}=await import('/lib/library.js')
      const db=await openLibrary()
      try{
        const {history,cursor}=db.photos[0].data
        return history[cursor].settings.masks[0].strokes.length
      }finally{db.dispose()}
    }),83)
  }finally{await browser.close()}
}
