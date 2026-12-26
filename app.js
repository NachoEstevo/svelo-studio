import {createRenderer} from './render/index.js'
import {openLibrary} from './lib/library.js'
import {newEdits,record,styleFrom} from './lib/settings.js'
import {connectPreview,decode} from './lib/preview.js'
import {$,escape,mount,modes,notify} from './ui/shell.js'
import {buildPanel} from './ui/panel.js'
import {viewport} from './ui/view.js'
import {dialogs} from './ui/dialogs.js'

mount()
const ctx={mode:'edit',maskIndex:0,ratio:0,split:.5,notify,commit,refresh,jump,switchMode,toggleClip}
let library,loadId=0,clipboard,importing=false

let hideSamples=false
try{hideSamples=localStorage.getItem('luma-hide-demos')==='yes'}catch{}

function visiblePhotos() {
  return hideSamples?library.photos.filter(p=>!p.demo):library.photos
}

function gallery() {
  $('photos').innerHTML=visiblePhotos().map((p,i)=>`
    <button class="thumb ${p===ctx.photo?'current':''}" title="${escape(p.name)}" data-index="${i}">
      <img id="thumb-${p.id}" alt="${escape(p.name)}" src="${p.thumb}" draggable="false">
      ${p.rating?'<small>★ '+p.rating+'</small>':''}
    </button>`).join('')
  document.querySelector('.thumb.current')?.scrollIntoView({block:'nearest',inline:'nearest'})
  $('examples').hidden=!library.photos.some(p=>p.demo)||!library.photos.some(p=>!p.demo)
  $('examples').querySelector('span').textContent=hideSamples?'Mostrar ejemplos':'Ocultar ejemplos'
  Array.from($('stars').children).forEach((b,i)=>b.classList.toggle('filled',i<ctx.photo.rating))
}

function rating(value) {
  ctx.photo.rating=value
  library.save(ctx.photo)
  gallery()
}

function save() {
  const {data}=ctx.photo
  $('undo').disabled=!data.cursor
  $('redo').disabled=data.cursor===data.history.length-1
  library.save(ctx.photo)
}

function commit(label) {
  if(record(ctx.photo.data,ctx.s,label)){
    save()
    ctx.thumb()
  }
  ctx.draw()
}

function jump(index) {
  const data=ctx.photo.data
  if(!data.history[index]) return
  data.cursor=index
  ctx.s=structuredClone(data.history[index].settings)
  save();refresh();ctx.thumb()
}

function refresh(reset=false) {
  buildPanel(ctx,reset)
  ctx.view.rebuild()
  ctx.draw()
}

function switchMode(mode) {
  ctx.mode=mode
  ctx.picking=false
  ctx.compare=false
  ctx.showMask=false
  ctx.clipping=false
  for(const id in modes) {
    $(id).classList.toggle('active',mode===id)
    $(id).setAttribute('aria-pressed',mode===id)
  }
  ctx.view.fit()
  refresh(true)
}

function toggleClip() {
  ctx.clipping=!ctx.clipping
  if(ctx.clipping&&ctx.compare) $('compare').click()
  document.querySelector('.graph')?.classList.toggle('warning',ctx.clipping)
  ctx.draw()
}

async function select(photo) {
  if(hideSamples&&photo?.demo) {
    const mine=visiblePhotos()
    if(mine.length) photo=mine[0]
    else hideSamples=false
  }
  if(!photo||photo===ctx.photo&&$('busy').hidden) return
  const token=++loadId
  $('busy').hidden=false
  try {
    const original=await decode(await library.original(photo.id))
    if(token!==loadId) return
    ctx.setImage(original)
    ctx.photo=photo
    const first=!photo.data
    photo.data??=newEdits(photo.id)
    if(first&&photo.data.cursor) ctx.thumb()
    ctx.s=structuredClone(photo.data.history[photo.data.cursor].settings)
    ctx.maskIndex=ctx.ratio=0
    $('filename').textContent=photo.name
    $('problem').hidden=true
    library.select(photo.id)
    gallery();save()
    switchMode(ctx.mode==='presets'?'presets':'edit')
  }catch(e) {
    if(!ctx.photo) problem(e)
    else { console.error(e);notify('No se pudo abrir la foto. '+e.message) }
  }finally{if(token===loadId) $('busy').hidden=true}
}

async function add(files) {
  if(!files.length||importing) return
  importing=true
  let first,failed=0
  for(const file of files) {
    try {
      if(!/^(image\/(jpeg|png|avif|webp|heic|heif))$/i.test(file.type)&&!/[.](jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) throw Error()
      const photo=await library.add(file)
      if(!first) {first=photo;await select(first)}
      else gallery()
    }catch{failed++}
  }
  importing=false
  if(failed) notify('No se pudieron abrir '+failed+' archivos. Probá con JPEG, PNG o WebP.',5000)
  else if(files.length>1) notify(files.length+' fotos importadas')
}

function showMenu(visible) {
  $('menu').hidden=!visible
  $('file-menu').setAttribute('aria-expanded',visible)
}

function wire() {
  dialogs(ctx,library,select)
  for(const key in modes) $(key).onclick=()=>switchMode(key)
  $('file-menu').onclick=()=>showMenu($('menu').hidden)
  document.addEventListener('click',e=>{if(!e.target.closest('#file-menu')) showMenu(false)})
  $('import').onclick=$('add').onclick=()=>$('files').click()
  $('files').onchange=e=>{add([...e.target.files]);e.target.value=''}
  window.ondragover=e=>{
    if(!e.dataTransfer.types.includes('Files')||$('dialog').open) return
    e.preventDefault()
    $('drop').hidden=false
  }
  window.ondragleave=e=>{if(!e.relatedTarget) $('drop').hidden=true}
  window.ondrop=e=>{
    e.preventDefault()
    $('drop').hidden=true
    if(!$('dialog').open) add([...e.dataTransfer.files])
  }
  $('examples').onclick=()=>{
    hideSamples=!hideSamples
    try{localStorage.setItem('luma-hide-demos',hideSamples?'yes':'no')}catch{}
    if(hideSamples&&ctx.photo.demo) select(visiblePhotos()[0])
    else gallery()
  }
  $('photos').onclick=e=>{
    const b=e.target.closest('button')
    if(b) select(visiblePhotos()[b.dataset.index])
  }
  $('strip').onwheel=e=>{
    if(e.deltaY&&$('strip').scrollWidth>$('strip').clientWidth) {
      e.preventDefault()
      $('strip').scrollLeft+=e.deltaY
    }
  }
  Array.from($('stars').children).forEach((b,i)=>b.onclick=()=>rating(ctx.photo.rating===i+1?0:i+1))
  $('undo').onclick=()=>jump(ctx.photo.data.cursor-1)
  $('redo').onclick=()=>jump(ctx.photo.data.cursor+1)
  $('copy').onclick=()=>{
    clipboard=styleFrom(ctx.s)
    $('paste').disabled=false
    notify('Ajustes copiados sin recorte ni máscaras.')
  }
  $('paste').disabled=true
  $('paste').onclick=()=>{
    Object.assign(ctx.s,structuredClone(clipboard))
    commit('Pegar ajustes');refresh()
  }
  window.onkeydown=keyDown
  window.onkeyup=window.onblur=()=>{if(ctx.before){ctx.before=false;ctx.draw()}}
}

function keyDown(e) {
  if($('dialog').open||!ctx.photo||e.target.matches('input:not([type=range]),textarea,select')) return
  const key=e.key.toLowerCase()
  const mod=e.metaKey||e.ctrlKey
  if(e.target.matches('input[type=range]')&&['arrowleft','arrowright'].includes(key)) return
  const shortcuts=mod?{z:e.shiftKey?'redo':'undo',y:'redo',e:'export',o:'import',c:'copy',v:'paste'}:
    {e:'edit',r:'crop',m:'masks',p:'presets',h:'history',f:'full',c:'compare',g:'film','+':'plus','=':'plus','-':'minus','?':'keys'}
  if(shortcuts[key]){
    e.preventDefault()
    $(shortcuts[key]).click()
  }else if(!mod&&/^[0-5]$/.test(key)) rating(+key)
  else if(key==='j') toggleClip()
  else if(key==='\\'&&!ctx.before){ctx.before=true;ctx.draw()}
  else if(key==='arrowright'||key==='arrowleft') {
    const photos=visiblePhotos()
    select(photos[photos.indexOf(ctx.photo)+(key==='arrowright'?1:-1)])
  }
  else if(key==='escape') {
    if(!$('menu').hidden) showMenu(false)
    else if(ctx.picking) ctx.pick(false)
    else if($('studio').classList.contains('expanded')) $('full').click()
    else switchMode('edit')
  }
}

function problem(error) {
  console.error(error)
  $('problem').hidden=false
  $('problem').textContent=error.message
  $('busy').hidden=true
}

async function boot() {
  $('busy').hidden=false
  const [db,renderer]=await Promise.all([openLibrary(message=>notify(message,7000)),createRenderer($('preview'))])
  library=db
  Object.assign(ctx,connectPreview(ctx,renderer,library),{engine:renderer.engine})
  ctx.storeCube=library.storeCube
  ctx.view=viewport(ctx,renderer)
  ctx.pick=ctx.view.pick
  await select(library.photos.find(p=>p.id===library.activeId)||library.photos[0])
  wire()
}
boot().catch(problem)
