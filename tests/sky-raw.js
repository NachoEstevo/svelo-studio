import {files} from '../docs/recovery-check/inputs.js'
import {winterSamples} from '../docs/masks/sky-raw-samples.js'
import {fingerprintBlob} from '../lib/fingerprint.js'
import {decodeRaw,isRaw,rawAccept,releaseRawFrame} from '../lib/raw.js'
import {sceneProxy} from '../lib/raw-scene.js'
import {selectionPixels,selectionSource,skyExposure} from '../lib/selection-source.js'
import {defaults} from '../lib/settings.js'
import {autoMask} from '../lib/subject.js'
import {createRenderer} from '../render/index.js'

// Spot checks in a 980 × 655 upright reference. Leave a gap on both sides of
// each skyline to avoid scoring uncertain edges as either sky or foreground.
const ridge=[[0,268],[28,271],[82,286],[188,292],[235,286],[304,300],[370,310],[420,327],
  [483,350],[504,350],[550,326],[569,319],[601,328],[630,317],[682,311],[746,310],
  [772,302],[795,301],[838,291],[886,288],[921,282],[979,268]]
const roof=[[0,353],[59,349],[78,329],[105,326],[508,243],[592,375],[623,379],[640,386],
  [705,378],[758,351],[790,362],[818,374],[826,371],[865,395],[979,398]]

function skyline(points,width) {
  let segment=1
  return Float64Array.from({length:width},(_,i)=>{
    const x=Math.min(979,(i+.5)*980/width)
    while(points[segment][0]<x)segment++
    const [x0,y0]=points[segment-1],[x1,y1]=points[segment]
    return (y0+(y1-y0)*(x-x0)/(x1-x0))/655
  })
}

// Both runs use exactly the same sample pixels, including the Canon bracket
// where a blown sky turns magenta in the neutral preview.
function regions(name,width) {
  if(name==='DSCF3861.RAF'){
    const line=skyline(ridge,width)
    return {
      Sky:(x,y,i)=>y<line[i]-.008,
      'Valley sky':(x,y,i)=>x>.405&&x<.67&&y>.46&&y<line[i]-.008,
      'Ridge spill':(x,y,i)=>y>line[i]+.008&&y<line[i]+.06,
      'Water spill':(x,y)=>y>.55&&y<.78&&x>.1&&x<.9,
    }
  }
  if(name==='DSCF0610.RAF'){
    const line=skyline(roof,width)
    return {
      Sky:(x,y,i)=>y<line[i]-.012,
      'House spill':(x,y,i)=>y>line[i]+.01&&y<line[i]+.25&&x>.13&&x<.58,
      'Tree spill':(x,y,i)=>y>line[i]+.012&&y<line[i]+.11&&x>.62&&x<.84,
      'Ground spill':(x,y)=>y>.65&&x>.1&&x<.95,
    }
  }
  if(/^IMG_722[123]\.CR2$/.test(name)){
    const clipped=name!=='IMG_7223.CR2'
    const leaf=(r,g,b)=>g>r+6&&g>b+4
    return {
      'Bright sky':(x,y,i,r,g,b)=>y<.4&&(clipped?r>220&&b>220&&g<r-15&&g<b-15:Math.min(r,g,b)>165),
      'Crown spill':(x,y,i,r,g,b)=>x>.54&&x<.66&&y>.15&&y<.35&&(clipped?leaf(r,g,b):g<115),
      'Foliage spill':(x,y,i,r,g,b)=>y<.48&&(clipped?leaf(r,g,b):Math.max(r,g,b)<110),
      'Ground spill':(x,y)=>y>.74&&x>.05&&x<.95,
    }
  }
  return {}
}

function winterRegions({areas,grid:[w,h]}) {
  const checks={}
  for(const [key,{rects}] of Object.entries(areas)){
    if(!rects)continue
    const name=key[0].toUpperCase()+key.slice(1).replace(/[A-Z]/g,c=>' '+c.toLowerCase())
    checks[name]=(x,y,i,r,g,b)=>{
      if(key==='darkBranches'&&Math.max(r,g,b)>=100)return false
      if(key==='darkBirds'&&Math.max(r,g,b)>=60)return false
      if(key==='brightGaps'&&Math.min(r,g,b)<=190)return false
      return rects.some(([left,top,right,bottom])=>x*w>=left&&x*w<right&&y*h>=top&&y*h<bottom)
    }
  }
  return checks
}

function measure(name,{width,height,photo,data:plain},guided,winter) {
  const areas={'Whole frame':()=>true,...(winter?winterRegions(winter):regions(name,width))}
  return Object.entries(areas).map(([label,include])=>{
    let samples=0,neutral=0,sky=0,changed=0
    for(let j=0;j<height;j++){
      const y=(j+.5)/height
      for(let i=0;i<width;i++){
        const k=4*(j*width+i)
        if(!include((i+.5)/width,y,i,photo[k],photo[k+1],photo[k+2]))continue
        samples++
        const a=plain?.[k]??0,b=guided?.[k]??0
        if(a>127)neutral++
        if(b>127)sky++
        if(a!==b)changed++
      }
    }
    return {label,samples,neutral,sky,changed}
  })
}

function add(parent,tag,text) {
  const el=document.createElement(tag)
  if(text!==undefined)el.textContent=text
  parent.append(el)
  return el
}

function thumbnail(panel,source,label,width,height) {
  const figure=add(panel,'figure')
  const canvas=add(figure,'canvas')
  const scale=400/Math.max(width,height)
  canvas.width=Math.max(1,Math.round(width*scale))
  canvas.height=Math.max(1,Math.round(height*scale))
  const paint=canvas.getContext('2d')
  if(source){
    paint.imageSmoothingQuality='high'
    paint.drawImage(source,0,0,canvas.width,canvas.height)
  }else paint.fillRect(0,0,canvas.width,canvas.height)
  add(figure,'figcaption',label)
}

async function select(renderer,frame,kind,signal,panel) {
  const start=performance.now()
  const {image,skyContext}=await selectionSource(renderer,frame,defaults(),kind,signal)
  const {width,height}=image
  const plain=kind==='plain'
  let url,mask,photo
  try{
    try{url=await autoMask(image,'sky',null,signal,skyContext)}
    catch(error){if(!error.message.startsWith('No clear sky'))throw error}
    const ms=Math.round(performance.now()-start)
    if(plain){
      photo=selectionPixels(image,width,height)
      thumbnail(panel,image,'Neutral photo',width,height)
    }
    if(url){
      mask=new Image()
      mask.src=url
      await mask.decode()
      if(mask.naturalWidth!==width||mask.naturalHeight!==height)throw Error('Mask size mismatch.')
    }
    thumbnail(panel,mask,(plain?'Neutral':'Sky guide')+' · '+(mask?ms+' ms':'No sky'),width,height)
    return {width,height,photo,data:mask&&selectionPixels(mask,width,height),ms,context:!!skyContext}
  }finally{image.close()}
}

const pct=(n,total)=>total?(n*100/total).toFixed(2)+'%':'—'
function table(article,areas) {
  const el=add(article,'table')
  const header=add(add(el,'thead'),'tr')
  for(const title of ['Area','Pixels','Neutral','Sky guide'])add(header,'th',title)
  const body=add(el,'tbody')
  for(const {label,samples,neutral,sky} of areas){
    const tr=add(body,'tr')
    for(const value of [label,samples.toLocaleString('en'),pct(neutral,samples),pct(sky,samples)])add(tr,'td',value)
  }
}

async function compare(renderer,file,signal,article) {
  const name=file.name
  const winter=winterSamples.photos.find(photo=>photo.file===name)
  const reference=Object.hasOwn(files,name)?files[name]:winter
  if(reference&&(file.size>512*1024*1024||await fingerprintBlob(file)!==reference.sha256))
    throw Error('This file does not match the published reference. Check the original or rename it to test coverage only.')
  const raw=await decodeRaw(file,'scene',{signal})
  try{
    if(!raw.scene)throw Error('This file has no scene-linear RAW data.')
    const frame=sceneProxy(raw.sceneProxy??raw,Math.min(2560,renderer.limit))
    const exposure=skyExposure(renderer.engine,frame,'sky')
    const panel=document.createElement('div')
    panel.className='photos'
    const plain=await select(renderer,frame,'plain',signal,panel)
    const guide=await select(renderer,frame,'sky',signal,panel)
    signal.throwIfAborted()
    const {width,height}=plain
    if(width!==guide.width||height!==guide.height)throw Error('Guide size mismatch.')
    const areas=measure(reference?name:'',plain,guide.data,winter)
    const camera=frame.scene.model||'RAW'
    const ev=exposure?(exposure>0?'+':'')+exposure.toFixed(2)+' EV guide':'Neutral guide'
    add(article,'p',[camera,width+' × '+height,ev,guide.context?'Separate context':'Shared input',
      areas.length>1?'Verified reference':'Coverage only'].join(' · '))
    article.append(panel)
    table(article,areas)
    return {name,camera,sha256:reference?.sha256??null,width,height,exposure,context:guide.context,
      neutralMs:plain.ms,skyMs:guide.ms,neutralEmpty:!plain.data,skyEmpty:!guide.data,areas}
  }finally{releaseRawFrame(raw)}
}

const byId=id=>document.getElementById(id)
const input=byId('input'),open=byId('open'),stop=byId('stop'),save=byId('save')
const status=byId('status'),results=byId('results')
const rows=[]
let controller
input.accept=rawAccept
open.onclick=()=>input.click()
stop.onclick=()=>controller?.abort()
input.onchange=async()=>{
  const queue=Array.from(input.files).filter(isRaw)
  input.value=''
  if(controller)return
  if(!queue.length){
    status.textContent='Choose a supported camera RAW file.'
    return
  }
  controller=new AbortController()
  const {signal}=controller
  open.disabled=save.disabled=true
  stop.disabled=false
  document.body.dataset.result='running'
  rows.length=0
  results.replaceChildren()
  let renderer
  try{
    renderer=await createRenderer(document.createElement('canvas'))
    for(const file of queue){
      if(signal.aborted)break
      status.textContent=(rows.length+1)+' / '+queue.length+' · '+file.name
      const article=document.createElement('article')
      add(article,'h2',file.name)
      try{rows.push(await compare(renderer,file,signal,article))}
      catch(error){
        if(signal.aborted)break
        add(article,'p',error.message).className='error'
        rows.push({name:file.name,error:error.message})
      }
      results.append(article)
    }
    const failed=rows.filter(row=>row.error).length
    document.body.dataset.result=signal.aborted?'stopped':failed?'fail':'pass'
    status.textContent=(signal.aborted?'Stopped · ':'')+(rows.length-failed)+' compared · '+failed+' failed'
  }catch(error){
    document.body.dataset.result='fail'
    status.textContent=error.message
  }finally{
    renderer?.dispose()
    controller=null
    open.disabled=false
    stop.disabled=true
    save.disabled=!rows.length
  }
}
save.onclick=()=>{
  const data=JSON.stringify({browser:navigator.userAgent,threshold:128,rows},null,2)
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  link.download='svelo-raw-sky.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
document.body.dataset.result='ready'
