import {decodeRaw,rawAccept,releaseRawFrame} from '../lib/raw.js'

const $=s=>document.querySelector(s)
const log=line=>$('pre').textContent+=line+'\n'
const now=()=>performance.now()
const ms=t=>t.toFixed(1)+' ms'
const mib=1048576
const form=$('form')
const start=$('button[type="submit"]'), stop=$('button[type="button"]')
const canvas=$('canvas')
$('input').accept=rawAccept

function heartbeat() {
  let last=now()
  const gaps=[]
  function beat() {
    const t=now()
    gaps.push(t-last)
    last=t
  }
  const timer=setInterval(beat,16)
  return ()=>{
    clearInterval(timer)
    beat()
    gaps.sort((a,b)=>a-b)
    const p95=gaps[Math.ceil(.95*gaps.length)-1]
    log('16 ms main-thread timer · p95 '+ms(p95)+' · max '+ms(gaps.at(-1))+
      ' · '+gaps.filter(x=>x>=50).length+' gaps ≥ 50 ms')
  }
}

async function measure(file,{mode,maxWorkers,signal,renderer}) {
  const options={signal,maxWorkers,parallel:maxWorkers!==0}
  const draws=[]
  function draw(image) {
    if(!renderer)return
    const t=now()
    renderer.setSource(image.sceneProxy,image)
    const set=now()
    renderer.draw({exposure:.2})
    const draw=now()
    renderer.histogram()
    draws.push([set-t,draw-set,now()-draw])
  }
  const begin=now()
  const first=await decodeRaw(file,'scene',{...options,preview:mode!=='direct'})
  const decoded=now()
  draw(first)
  const ready=now()
  const image=first.rawPreview?
    await (first.refineRaw?.(signal)??decodeRaw(file,'scene',options)):first
  if(image.rawPreview||!image.scene)throw Error('Full quality was unavailable.')
  if(image!==first)draw(image)
  const full=now()-begin
  const fit=image.sceneProxy.raw16, native=image.raw16
  const bytes=native.byteLength+(fit.buffer===native.buffer?0:fit.byteLength)
  const detail=image.rawAccelerated?'X-Trans × '+image.rawThreads:'LibRaw serial'
  const preview=first.rawPreview?'preview ':'full '
  const readyTime=renderer?' · first draw '+ms(ready-begin):''
  log(image.scene.model+' · '+image.naturalWidth+' × '+image.naturalHeight+' · '+detail+
    ' · '+(bytes/mib).toFixed(1)+' MiB of frame data')
  log(preview+ms(decoded-begin)+readyTime+' · total '+ms(full))
  if(draws.length)log('Set source / draw / histogram · '+draws.map(d=>d.map(ms).join(' / ')).join(' → '))
  if(mode==='direct')releaseRawFrame(image)
  return full
}

async function run(files,mode,maxWorkers,rounds,hold,signal) {
  let renderer, retained, finish
  canvas.hidden=mode!=='ui'
  try {
    if(mode==='ui') {
      const {createRenderer}=await import('../render/index.js')
      renderer=await createRenderer(canvas)
    }
    signal.throwIfAborted()
    retained=new Uint8Array(hold*mib)
    for(let i=0;i<retained.length;i+=4096)retained[i]=(i/4096)%251+1
    log(mode+' · '+files.length+' file(s) × '+rounds+' · '+hold+' MiB retained')
    const wall=Date.now(), begin=now()
    finish=heartbeat()
    let slowest=0
    for(let round=1;round<=rounds;round++)for(const file of files) {
      signal.throwIfAborted()
      log('\n'+round+' / '+rounds+' · '+file.name)
      const t=await measure(file,{mode,maxWorkers,signal,renderer})
      slowest=Math.max(slowest,t)
    }
    const end=Date.now()
    log('\nBatch '+ms(now()-begin)+' · slowest file '+ms(slowest))
    log('Process sample window '+wall+' – '+end+' ms since Unix epoch')
  } finally {
    finish?.()
    retained?.buffer.transfer?.(0)
    renderer?.dispose()
  }
}

form.onsubmit=async event=>{
  event.preventDefault()
  const {mode,workers,rounds,hold}=form.elements
  const files=[...$('input').files]
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  $('pre').textContent=''
  start.disabled=$('fieldset').disabled=true
  stop.disabled=false
  stop.onclick=cancel
  document.body.dataset.result='running'
  const warn=()=>log('Tab visibility changed. Repeat in the foreground for comparable timings.')
  document.addEventListener('visibilitychange',warn)
  try {
    await run(files,mode.value,workers.value===''?undefined:Number(workers.value),
      Number(rounds.value),Number(hold.value),controller.signal)
    document.body.dataset.result='pass'
  } catch(error) {
    log(controller.signal.aborted?'Stopped.':'Error · '+error.message)
    document.body.dataset.result=controller.signal.aborted?'stopped':'fail'
  } finally {
    document.removeEventListener('visibilitychange',warn)
    start.disabled=$('fieldset').disabled=false
    stop.disabled=true
    stop.onclick=null
  }
}
