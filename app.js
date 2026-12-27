import {addBitmapMask} from './ui/brush.js'
import {prepareMasks} from './render/brush.js'
import {isRaw,rawAccept} from './lib/raw.js'
import {setupProof} from './ui/proof.js'
import {applySettings} from './lib/batch.js'
import {createRenderer} from './render/index.js'
import {openLibrary} from './lib/library.js'
import {defaults,newEdits,record,styleFrom,applyStyle} from './lib/settings.js'
import {connectPreview,decode} from './lib/preview.js'
import {$,activate,escape,mount,modes,tools,notify} from './ui/shell.js'
import {buildPanel} from './ui/panel.js'
import {viewport} from './ui/view.js'
import {dialogs,shortcuts as showShortcuts} from './ui/dialogs.js'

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
    <button class="thumb ${p===ctx.photo?'current':''}" title="${escape(p.name)}" aria-label="${escape(p.name)}" aria-current="${p===ctx.photo}" data-index="${i}">
      <img id="thumb-${p.id}" alt="${escape(p.name)}" src="${p.thumb}" draggable="false">
      ${p.rating?'<small>★ '+p.rating+'</small>':''}
    </button>`).join('')
  document.querySelector('.thumb.current')?.scrollIntoView({block:'nearest',inline:'nearest'})
  $('examples').hidden=!library.photos.some(p=>p.demo)||!library.photos.some(p=>!p.demo)
  $('examples').querySelector('span').textContent=hideSamples?'Show samples':'Hide samples'
  Array.from($('stars').children).forEach((b,i)=>b.classList.toggle('filled',i<ctx.photo.rating))
}

function rating(value) {
  ctx.photo.rating=value
  library.save(ctx.photo)
  gallery()
}

function save(persist=true) {
  const {data}=ctx.photo
  $('undo').disabled=!data.cursor
  $('redo').disabled=data.cursor===data.history.length-1
  if(persist) library.save(ctx.photo)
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
  ctx.s={...defaults(),...structuredClone(data.history[index].settings)}
  save();refresh();ctx.thumb()
}

function refresh(reset=false) {
  buildPanel(ctx,reset)
  ctx.view.rebuild()
  ctx.draw()
}

function switchMode(mode) {
  ctx.opticTool=ctx.subjectPick=null
  ctx.healIndex=0
  ctx.mode=mode
  ctx.pointAnchor=null
  ctx.sampling=null
  ctx.skin=ctx.showRange=false
  $('point-pin').hidden=true
  ctx.picking=ctx.inspecting=false
  ctx.probe=null
  ctx.compare=false
  ctx.showMask=false
  ctx.clipping=0
  activate(mode)
  ctx.view.fit()
  refresh(true)
}

function toggleClip(flag) {
  if(ctx.compare) $('compare').click()
  ctx.clipping=flag?(ctx.clipping^flag):(ctx.clipping?0:3)
  document.querySelectorAll('.clip').forEach(b=>b.setAttribute('aria-pressed',!!(ctx.clipping&+b.dataset.flag)))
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
    const original=library.takePreview(photo.id)??await decode(await library.original(photo.id))
    await prepareMasks(photo.data?.history[photo.data.cursor].settings||{})
    if(token!==loadId) return
    ctx.setImage(original)
    ctx.photo=photo
    const first=!photo.data
    photo.data??=newEdits(photo.id)
    if(photo.thumbDirty || first&&photo.data.cursor) ctx.thumb()
    ctx.s={...defaults(),...structuredClone(photo.data.history[photo.data.cursor].settings)}
    ctx.pointIndex=ctx.maskIndex=ctx.ratio=0
    $('filename').textContent=photo.name
    $('preview').setAttribute('aria-label',photo.name)
    $('file-menu').title=photo.name+' · '+photo.width+' × '+photo.height+' px'
    $('problem').hidden=true
    library.select(photo.id)
    gallery();save(first)
    switchMode(['presets','cube'].includes(ctx.mode)?ctx.mode:'edit')
  }catch(e) {
    if(!ctx.photo) problem(e)
    else { console.error(e);notify('Could not open photo. '+e.message) }
  }finally{if(token===loadId) $('busy').hidden=true}
}

async function add(files) {
  if(!files.length||importing) return
  if(files.length===1&&/\.luma(?:-sidecar)?$/i.test(files[0].name)) {
    return (await import('./ui/project.js')).openProject(ctx,files[0])
  }
  importing=true
  let first,failed=0,failure=''
  for(const file of files) {
    try {
      if(!isRaw(file)&&!/^(image\/(jpeg|png|avif|webp|heic|heif))$/i.test(file.type)&&!/[.](jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) throw Error()
      if(isRaw(file))notify('Developing '+file.name+'…',3000)
      const photo=await library.add(file,!first)
      if(!first) {first=photo;await select(first)}
      else if(files.length>20) notify('Importing '+file.name,1500)
    }catch(error){failed++;failure=error.message}
  }
  importing=false
  if(first&&files.length>1) gallery()
  if(failed===1&&failure)notify(failure,5500)
  else if(failed) notify('Unable to open '+failed+' file(s). Try JPEG, PNG or WebP.',5000)
  else if(files.length>1) notify(files.length+' photos imported')
}

function showMenu(visible) {
  $('menu').hidden=!visible
  $('file-menu').setAttribute('aria-expanded',visible)
}

function wire() {
  dialogs(ctx,library,select)
  setupProof(ctx)
  $('files').accept+=','+rawAccept+',.luma,.luma-sidecar'
  $('project').onclick=async()=> (await import('./ui/project.js')).openProject(ctx)
  $('library').onclick=async()=>{
    const {openLibraryGrid}=await import('./ui/library.js')
    openLibraryGrid(ctx)
  }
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
    notify('Settings copied. Crops and masks stay with each photo.')
  }
  $('paste').disabled=true
  $('paste').onclick=()=>{
    applyStyle(ctx.s,clipboard)
    commit('Paste settings');refresh()
  }
  window.onkeydown=keyDown
  window.onkeyup=window.onblur=e=>{
    if(ctx.before&&(e.type==='blur'||e.code==='Backslash'||e.key==='\\')){
      ctx.before=false;$('before').hidden=true;ctx.draw()
    }
  }
}

function keyDown(e) {
  if($('dialog').open||!ctx.photo||e.target.matches('input[type=text],input[type=number],textarea')) return
  const key=e.key.toLowerCase()
  const mod=e.metaKey||e.ctrlKey
  if(e.target.matches('select,input[type=range]')&&key.startsWith('arrow')) return
  if(e.target.matches('select')&&/^[0-9]$/.test(key)) return
  const shortcuts=mod?{z:e.shiftKey?'redo':'undo',y:'redo',e:'export',o:'import',c:'copy',v:'paste'}:
    {...tools,b:'library',f:'full',c:'compare',g:'film','+':'plus','=':'plus','-':'minus','?':'keys'}
  if(Object.hasOwn(shortcuts,key)){
    e.preventDefault()
    if(key==='?') showShortcuts()
    else $(shortcuts[key]).click()
  }else if(mod&&key==='s'){e.preventDefault();$('project').click()}
  else if(mod||e.altKey) return
  else if(/^[0-5]$/.test(key)) rating(+key)
  else if(key==='o'&&ctx.mode==='point') $('show-range')?.click()
  else if(key==='i') $('inspect')?.click()
  else if(key==='j') toggleClip()
  else if(key==='\\'&&!ctx.before){ctx.before=true;$('before').hidden=false;ctx.draw()}
  else if(key==='arrowright'||key==='arrowleft') {
    e.preventDefault()
    const photos=visiblePhotos()
    select(photos[photos.indexOf(ctx.photo)+(key==='arrowright'?1:-1)])
  }
  else if(key==='escape') {
    if(!$('menu').hidden) showMenu(false)
    else if(ctx.opticTool){ctx.opticTool=null;ctx.refresh()}
    else if(ctx.subjectPick){ctx.subjectPick=null;ctx.refresh()}
    else if(ctx.sampling&&$('cancel-point')) $('cancel-point').click()
    else if(ctx.inspecting) $('inspect').click()
    else if(ctx.picking) ctx.pick(false)
    else if(ctx.probe) $('close-inspector').click()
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
  ctx.highPrecision=renderer.highPrecision
  ctx.exportImage=renderer.exportImage
  ctx.bakeColor=renderer.bakeColor
  ctx.sampleBase=renderer.sampleBase
  ctx.addBitmapMask=(bitmap,label,point)=>addBitmapMask(ctx,bitmap,label,point)
  ctx.library=library
  ctx.gallery=gallery
  ctx.applySettings=photos=>applySettings(ctx,renderer,photos)
  ctx.select=photo=>{
    if(hideSamples&&photo.demo){
      hideSamples=false
      try{localStorage.setItem('luma-hide-demos','no')}catch{}
    }
    return select(photo)
  }
  ctx.clipboard=()=>clipboard
  ctx.view=viewport(ctx,renderer)
  ctx.pick=ctx.view.pick
  await select(library.photos.find(p=>p.id===library.activeId)||library.photos[0])
  wire()
}
boot().catch(problem)
