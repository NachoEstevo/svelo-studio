import {decodeRaw,rawAccept,isRaw} from '../lib/raw.js'
import {createRenderer} from '../render/index.js'
import {comparePatch,portraitSize as size} from './detail-crops.js'

const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const overview=$('overview')
const canvas=document.createElement('canvas')
const file=$('file')
file.accept=rawAccept
let renderer,image,w,h,x,y,urlTimer
const clamp=(v,limit)=>Math.max(0,Math.min(limit-size,Math.round(v)))
const exposure=()=>Number($('ev').value)
const status=text=>{
  $('status').textContent=text
  $('status').hidden=!text
}
function preview() {
  renderer.draw({exposure:exposure()})
  overview.width=canvas.width
  overview.height=canvas.height
  overview.getContext('2d').drawImage(canvas,0,0)
}
function select(left,top) {
  x=clamp(left,w)
  y=clamp(top,h)
  const style=$('target').style
  style.left=100*x/w+'%'
  style.top=100*y/h+'%'
  style.width=100*size/w+'%'
  style.height=100*size/h+'%'
  $('position').textContent='X '+x+'   Y '+y
  const lines=[]
  $('crops').replaceChildren()
  try{
    const notice=comparePatch(renderer,canvas,image,x+','+y,$('crops'),line=>lines.push(line),{skin:true,ev:exposure()})
    const query=new URLSearchParams({patch:x+','+y,ev:exposure()})
    clearTimeout(urlTimer)
    urlTimer=setTimeout(()=>history.replaceState(null,'','?'+query),200)
    $('notice').textContent=notice||
      'Compare the last two crops to v7. Recover texture uses only the sampled range. Skin color changes hue and chroma separately. Grain and texture both affect the measurements.'
    status('')
  }catch(error){
    $('notice').textContent=''
    status(error.message)
  }
  document.querySelector('pre').textContent=lines.join('\n')
}
async function load(raw) {
  if(!raw||file.disabled)return
  if(!isRaw(raw))return status('Choose a camera RAW such as ARW, NEF, RAF or DNG.')
  clearTimeout(urlTimer)
  file.disabled=$('choose').disabled=$('replace').disabled=true
  $('workspace').hidden=true
  status('Developing the full RAW…')
  try{
    renderer?.dispose()
    renderer=image=null
    image=await decodeRaw(raw,'scene')
    w=image.naturalWidth
    h=image.naturalHeight
    if(!image.scene||Math.min(w,h)<size)throw Error('Choose a scene-linear RAW at least 80 pixels on each side.')
    renderer=await createRenderer(canvas)
    renderer.display.set('srgb')
    renderer.setSource(image.sceneProxy,image)
    $('camera').textContent=[image.rawInfo.model,image.rawInfo.iso].filter(Boolean).join(' · ')
    const ev=Number(params.get('ev'))
    $('ev').value=Number.isFinite(ev)&&Math.abs(ev)<=5?ev:0
    const patch=params.get('patch')
    const [left,top]=/^\d+,\d+$/.test(patch)?patch.split(',').map(Number):[(w-size)/2,(h-size)/2]
    params.delete('patch')
    params.delete('ev')
    preview()
    $('intro').hidden=true
    $('workspace').hidden=$('replace').hidden=false
    select(left,top)
  }catch(error){
    renderer?.dispose()
    renderer=image=null
    $('intro').hidden=false
    $('replace').hidden=true
    status(error.message)
  }finally{
    file.disabled=$('choose').disabled=$('replace').disabled=false
    file.value=''
  }
}
$('choose').onclick=$('replace').onclick=()=>file.click()
file.onchange=()=>load(file.files[0])
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])}
overview.onclick=e=>{
  const rect=overview.getBoundingClientRect()
  select((e.clientX-rect.left)*w/rect.width-size/2,(e.clientY-rect.top)*h/rect.height-size/2)
}
overview.onkeydown=e=>{
  const step=e.shiftKey?10:1
  const dir={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key]
  if(dir){e.preventDefault();select(x+dir[0],y+dir[1])}
}
$('scale').onchange=e=>{
  $('crops').style.setProperty('--zoom',e.target.value+'px')
  $('crops').classList.toggle('native',+e.target.value===size)
}
$('ev').onchange=e=>{
  e.target.value=Math.max(-5,Math.min(5,exposure()))
  preview()
  select(x,y)
}
