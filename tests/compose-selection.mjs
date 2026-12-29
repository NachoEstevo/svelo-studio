// Opt in with a running source server and separate Playwright installation.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

async function manual(){
  const {createMask,brush,combineMask,invertMask,tintMask,wand,selectObject,
    featherMask,shiftMask,maskBlob,shapeMask}=await import('/lib/compose/selection.js')
  function check(condition,info){if(!condition)throw Error(info)}
  const read=(c,x,y)=>c.getContext('2d').getImageData(x,y,1,1).data
  const alpha=(c,x,y)=>read(c,x,y)[3]
  const at=(x,y)=>({x:x/100,y:y/100})
  const capped=createMask(10000,5000)
  check(capped.width===2048&&capped.height===1024,'long edge')
  const mask=createMask(100,100)
  brush(mask,at(25,50),at(75,50),{radius:10,opacity:.5})
  check(alpha(mask,50,50)===128&&alpha(mask,24,49)===128&&alpha(mask,10,50)===0,'half paint and rounded ends')
  const tinted=tintMask(mask,'#ff0000')
  check(alpha(tinted,50,50)===128&&read(tinted,50,50)[1]===0&&read(mask,50,50)[1]===255,'overlay')
  const inverted=invertMask(mask)
  check(alpha(inverted,50,50)===127&&alpha(mask,50,50)===128,'nondestructive inversion')
  brush(mask,null,at(50,50),{radius:6,erase:true})
  check(alpha(mask,50,50)===0&&alpha(mask,25,50)===128,'eraser')
  check(tinted===tintMask(mask,undefined,tinted)&&alpha(tinted,50,50)===0&&alpha(tinted,25,50)===128,'erase in reused overlay')
  check(tintMask(mask,undefined,mask)!==mask&&tintMask(capped,undefined,tinted)!==tinted,'safe overlay resize')
  brush(mask,at(-100,5),at(200,5),{radius:3})
  check(alpha(mask,1,5)===255&&alpha(mask,99,5)===255,'clipped brush')
  const rect=shapeMask(100,100,'rectangle',[at(75,75),at(25,25)])
  const disk=shapeMask(100,100,'ellipse',[at(75,75),at(25,25)])
  const linear=shapeMask(100,100,'linear',[at(25,50),at(75,50)])
  const radial=shapeMask(100,100,'radial',[at(50,50),at(75,50)])
  check(alpha(linear,10,20)===255&&Math.abs(alpha(linear,50,20)-128)<6&&!alpha(linear,92,20),'linear fade')
  check(alpha(radial,50,50)>240&&Math.abs(alpha(radial,50,62)-128)<7&&!alpha(radial,17,50),'radial fade')
  const triangle=shapeMask(100,100,'lasso',[at(0,0),at(100,0),at(0,100)])
  check(alpha(rect,25,25)===255&&alpha(disk,25,25)===0&&alpha(disk,50,50)===255,'box and ellipse')
  check(alpha(triangle,40,40)===255&&alpha(triangle,60,60)===0,'closed lasso')
  check(alpha(combineMask(rect,triangle,'subtract'),30,30)===0,'subtract')
  check(alpha(combineMask(rect,triangle,'add'),10,10)===255,'add')
  check(alpha(combineMask(rect,triangle,'intersect'),10,10)===0,'intersect')
  check(alpha(combineMask(rect,triangle,'replace'),60,60)===0,'replace')
  check(alpha(combineMask(null,rect,'subtract'),15,15)===255,'subtract from whole layer')
  check(alpha(shiftMask(rect,4),21,50)===255&&alpha(shiftMask(rect,-4),28,50)===0,'shift')
  const soft=featherMask(rect,2)
  check(alpha(soft,24,50)>0&&alpha(soft,25,50)<255&&alpha(rect,24,50)===0,'feather')
  const blob=await maskBlob(soft)
  const saved=await createImageBitmap(blob)
  const copy=combineMask(null,saved)
  check(blob.type==='image/png'&&saved.width===100&&alpha(soft,24,50)===alpha(copy,24,50),'round trip')
  saved.close()
  const source=createMask(100,100,true),ctx=source.getContext('2d')
  ctx.fillStyle='#e00'
  ctx.fillRect(40,0,20,100)
  const island=await wand(source,at(25,50))
  check(alpha(island,25,50)===255&&alpha(island,75,50)===0,'contiguous')
  const all=await wand(source,at(25,50),15,null,false)
  check(alpha(all,75,50)===255&&alpha(all,50,50)===0,'all similar colors')
  check(read(source,50,50)[1]===0,'original preserved')
  const stop=new AbortController()
  const pending=wand(source,at(25,50),15,stop.signal)
  stop.abort()
  const failed=await Promise.allSettled([pending,wand(source,at(-1,2)),wand(createMask(1,1),at(50,50)),
    selectObject(source,'subject'),selectObject(source,'people',null,stop.signal)])
  check(failed.every(task=>task.status==='rejected'),'abort and invalid selections')
  return 'Manual masks, PNG, transparency, abort and wand passed'
}

async function highDetail(){
  const {selectObject,combineMask,maskBlob,invertMask,brush,shiftMask,createMask}=await import('/lib/compose/selection.js')
  const photo=new Image()
  photo.src='/assets/photos/1.jpg'
  await photo.decode()
  const image=document.createElement('canvas')
  image.width=3072
  image.height=2048
  const ctx=image.getContext('2d')
  ctx.drawImage(photo,0,0,3072,2048)
  // Tiny features disappear in the preview. A translucent pixel should
  // remain fully selected, as rendering applies the source alpha later.
  ctx.clearRect(600,120,2,1)
  ctx.fillStyle='rgba(170,200,240,.5)'
  ctx.fillRect(601,120,1,1)
  ctx.fillStyle='black'
  ctx.fillRect(610,100,1,40)
  const original=await maskBlob(image)
  const preview=await createImageBitmap(original,{resizeWidth:1536,resizeHeight:1024,resizeQuality:'high'})
  const post=Worker.prototype.postMessage
  let reused=false
  Worker.prototype.postMessage=function(msg,buffers){
    if(msg.cached)reused=true
    return post.call(this,msg,buffers)
  }
  try{
    const quick=await selectObject(preview,'sky')
    const fine=await selectObject(preview,'sky',null,null,null,original)
    const at=(mask,x)=>mask.getContext('2d').getImageData(x,120,1,1).data[3]
    if(!reused||quick.width!==1536||fine.width!==3072||fine.height!==2048)throw Error('High detail prediction or size')
    const samples=[600,601,609,610,611].map(x=>at(fine,x))
    if(samples[0]||samples[1]<240||samples[2]<240||samples[3]>16||samples[4]<240)throw Error('Sky alpha: '+samples)
    const combined=combineMask(createMask(1536,1024,true),fine,'intersect',true)
    brush(combined,null,{x:650/3072,y:120/2048},{radius:5,erase:true})
    const saved=await createImageBitmap(await maskBlob(combined))
    const inverse=invertMask(saved)
    saved.close()
    if(inverse.width!==3072||at(inverse,650)!==255||at(inverse,610)!==255||at(inverse,611)>15||
      shiftMask(inverse,1).width!==3072||combineMask(inverse,quick,'subtract').width!==3072)
      throw Error('High detail lost on edit')
    return 'High detail sky, cached scene, wire, transparency and PNG edits passed'
  }finally{
    Worker.prototype.postMessage=post
    preview.close()
  }
}

async function portraitState(){
  const {selectObject,createMask}=await import('/lib/compose/selection.js')
  const {autoMaskCanvas}=await import('/lib/subject.js')
  const original=new Image(),mutable=new Image()
  original.src='/assets/photos/portrait.jpg'
  await original.decode()
  const canvas=createMask(384,512),ctx=canvas.getContext('2d')
  const workers=[],sizes=[]
  let expire
  const post=Worker.prototype.postMessage
  const timeout=window.setTimeout
  Worker.prototype.postMessage=function(msg,buffers){
    if(msg.alpha){
      workers.push(!!msg.cached)
      if(msg.cached)sizes.push(msg.cached.byteLength)
    }
    return post.call(this,msg,buffers)
  }
  window.setTimeout=(fn,delay,...args)=>{
    if(delay===30000)expire=fn
    return timeout(fn,delay,...args)
  }
  function update(shift,alpha=1){
    ctx.clearRect(0,0,384,512)
    ctx.globalAlpha=alpha
    ctx.drawImage(original,shift,0,384,512)
  }
  async function compare(source) {
    const alpha=await selectObject(source,'people')
    const reference=await autoMaskCanvas(source,'people',null,null,null,false)
    const read=img=>img.getContext('2d').getImageData(0,0,384,512).data
    const a=read(alpha),b=read(reference)
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i+3]-b[i])>1)throw Error('Mask used an old portrait prediction')
    }
  }
  try{
    update(0)
    await compare(canvas)
    await compare(canvas)
    update(60)
    await compare(canvas)
    mutable.src=canvas.toDataURL()
    await mutable.decode()
    await compare(mutable)
    update(-60)
    mutable.src=canvas.toDataURL()
    await mutable.decode()
    await compare(mutable)
    await compare(mutable)
    expire()
    await compare(mutable)
    update(0,.5)
    const translucent=await selectObject(canvas,'people')
    const cheek=translucent.getContext('2d').getImageData(190,264,1,1).data[3]
    if(cheek<235)throw Error('Layer alpha would be counted twice')
    return {workers,sizes}
  }finally{
    Worker.prototype.postMessage=post
    window.setTimeout=timeout
  }
}

async function photoTests(){
  const {selectObject,invertMask,maskBlob,wand,brush,shiftMask,featherMask}=await import('/lib/compose/selection.js')
  const {autoMaskCanvas}=await import('/lib/subject.js')
  const samples=[
    [1,'sky',null,[.2,.06],[.22,.8]],
    [2,'subject',{box:[.74,.17,.18,.24]},[.82,.30],[.1,.1]],
    [4,'vegetation',null,[.1,.38],[.9,.2]],
    [4,'subject',{x:.426,y:.682},[.426,.682],[.1,.1]],
    [5,'subject',{x:.72,y:.77},[.72,.77],[.55,.25]],
    [5,'subject',{x:.137,y:.16},[.137,.16],[.72,.77]],
    [5,'buildings',null,[.15,.4],[.92,.05]],
    [6,'sky',null,[.2,.06],[.22,.8]],
    [6,'mountains',null,[.65,.25],[.7,.75]],
    [6,'water',null,[.32,.78],[.15,.07]],
    [7,'sky',null,[.45,.15],[.15,.55]],
    [7,'water',null,[.81,.75],[.5,.1]],
    [8,'vegetation',null,[.53,.88],[.12,.1]],
    [8,'water',null,[.6,.7],[.2,.1]],
    [8,'sky',null,[.2,.06],[.27,.85]],
    [8,'subject',{x:.44,y:.5},[.44,.5],[.2,.06]],
    [8,'subject',{box:[.37,.31,.16,.49]},[.44,.5],[.2,.06]],
    ['portrait','face',{x:.494,y:.517},[.494,.517],[.04,.04]],
    ['portrait','hair',null,[.5,.18],[.5,.84]],
    ['portrait','people',null,[.5,.84],[.04,.04]],
    ['portrait','skin',null,[.494,.517],[.04,.04]]
  ]
  const read=mask=>mask.getContext('2d').getImageData(0,0,mask.width,mask.height).data
  const check=(pass,msg)=>{if(!pass)throw Error(msg)}
  const metrics=[]
  let bench
  const scenes=[]
  const post=Worker.prototype.postMessage
  Worker.prototype.postMessage=function(msg,buffers){
    if(msg.alpha&&msg.scene)scenes.push([msg.kind,msg.cached?.byteLength||0])
    return post.call(this,msg,buffers)
  }
  for(const [file,kind,point,positive,negative] of samples){
    const img=new Image()
    img.src='/assets/photos/'+file+'.jpg'
    await img.decode()
    let t=performance.now()
    const mask=await selectObject(img,kind,point)
    const ms=Math.round(performance.now()-t)
    const {width:w,height:h}=mask
    const data=read(mask),inverse=read(invertMask(mask))
    const sample=([x,y])=>data[4*(Math.floor(x*w)+w*Math.floor(y*h))+3]
    check(Math.max(w,h)===1536&&sample(positive)>127&&sample(negative)<16,'Probe '+file+' '+kind)
    t=performance.now()
    const oldMask=await autoMaskCanvas(img,kind,point,null,null,false)
    const referenceMs=Math.round(performance.now()-t)
    const gray=read(oldMask)
    let partial=0,mismatch=0
    for(let i=0;i<data.length;i+=4){
      const a=data[i+3]
      if(a>0&&a<255)partial++
      if(Math.abs(a+inverse[i+3]-255)>1||Math.abs(a-gray[i])>1)mismatch++
    }
    check(partial>0&&!mismatch,'Matte discrepancy '+kind+' · '+mismatch+' / '+w*h)
    const png=await maskBlob(mask)
    metrics.push({file,kind:point?.box?'box':kind,partial,mismatch,ms,referenceMs,size:png.size})
    if(!bench){
      t=performance.now()
      const selected=await wand(img,{x:.2,y:.06},15)
      const color=Math.round(performance.now()-t)
      t=performance.now()
      const grown=shiftMask(mask,6)
      const shift=Math.round(performance.now()-t)
      t=performance.now()
      featherMask(grown,3)
      const feather=Math.round(performance.now()-t)
      t=performance.now()
      for(let i=0;i<100;i++)brush(selected,{x:i/100,y:.5},{x:(i+1)/100,y:.5},{radius:32})
      bench={color,shift,feather,brush100:Math.round(performance.now()-t)}
    }
  }
  // A sky-free scene provides a negative control for the detector.
  const dunes=new Image()
  dunes.src='/assets/photos/3.jpg'
  await dunes.decode()
  const result=await selectObject(dunes,'sky').catch(error=>error.message)
  Worker.prototype.postMessage=post
  check(typeof result==='string'&&result.startsWith('No clear sky'),'Unexpected sky in dunes')
  return {metrics,bench,scenes}
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const errors=[]
  try{
    const page=await browser.newPage()
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(origin+'/tests/subject.html')
    await page.waitForFunction(()=>['pass','fail'].includes(document.body.dataset.result),null,{timeout:90000})
    assert.equal(await page.locator('body').getAttribute('data-result'),'pass',await page.locator('pre').innerText())
    console.log(name,browser.version(),'Develop regression passed',await page.evaluate(manual))
    console.log(await page.evaluate(highDetail))
    const {metrics,bench,scenes}=await page.evaluate(photoTests)
    const bytes=32*32*32
    assert.deepEqual(scenes,[
      ['sky',0],['vegetation',0],['buildings',0],['sky',0],['mountains',bytes],['water',bytes],
      ['sky',0],['water',bytes],['vegetation',0],['water',bytes],['sky',bytes],['sky',0]
    ])
    console.table(metrics)
    console.log('Timing in ms',bench)
    const {workers,sizes}=await page.evaluate(portraitState)
    assert.deepEqual(workers.slice(0,3),[false,true,false])
    assert.deepEqual(workers.slice(4),[false,true,false,false])
    assert.ok(sizes.length&&sizes.every(n=>n===256*256*6*4))
    console.log('Mutable canvas, changed img.src, expiry and translucent source passed')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
