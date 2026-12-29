import {findShortcut} from './ui/palette.js'
import {developSearch} from './ui/develop-search.js'
import {toggleSelectionView} from './ui/selection-view.js'
import {copySettings} from './lib/edit-media.js'
import {addBitmapMask,resizeBrush} from './ui/brush.js'
import {prepareMasks} from './render/brush.js'
import {composeExample,connectCompose} from './ui/compose-open.js'
import {icon} from './ui/icons.js'
import {addPhotos,updateComposeButton} from './ui/import.js'
import {setupStorage} from './ui/library-status.js'
import {rawAccept} from './lib/raw.js'
import {setupDisplay} from './ui/display.js'
import {setupProof} from './ui/proof.js'
import {applySettings} from './lib/batch.js'
import {createRenderer} from './render/index.js'
import {openLibrary,loadPhoto} from './lib/library.js'
import {defaults,newEdits,record,styleFrom,applyStyle} from './lib/settings.js'
import {connectPreview} from './lib/preview.js'
import {$,activate,cancelDrag,escape,mount,modes,tools,notify} from './ui/shell.js'
import {buildPanel} from './ui/panel.js'
import {viewport} from './ui/view.js'
import {dialogs,shortcuts as showShortcuts} from './ui/dialogs.js'

mount()
const ctx={mode:'edit',maskIndex:0,ratio:0,split:.5,notify,commit,refresh,jump,switchMode,toggleClip}
let library,loadId=0,clipboard,loading

let hideSamples=false
try{hideSamples=localStorage.getItem('luma-hide-demos')==='yes'}catch{}

function visiblePhotos() {
  return hideSamples?library.photos.filter(p=>!p.demo):library.photos
}

function gallery() {
  ctx.refreshStorage?.()
  $('photos').innerHTML=visiblePhotos().map((p,i)=>`
    <button class="thumb ${p===ctx.photo?'current':''}" title="${escape(p.name)}" aria-label="${escape(p.name)}" aria-current="${p===ctx.photo}" data-index="${i}">
      <img id="thumb-${p.id}" alt="${escape(p.name)}" src="${p.thumb}" draggable="false">
      ${ctx.compositions?.has(p.id)?'<i class="has-layers" title="Open composition">'+icon('layers',13)+'</i>':''}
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

function save(persist=true,options) {
  const {data}=ctx.photo
  $('undo').disabled=!data.cursor
  $('redo').disabled=data.cursor===data.history.length-1
  if(persist) library.save(ctx.photo,options)
}

function commit(label,group) {
  if(record(ctx.photo.data,ctx.s,label,group)){
    save()
    ctx.thumb()
  }
  ctx.draw()
}

function jump(index) {
  if(cancelDrag())return
  const data=ctx.photo.data
  if(!data.history[index]) return
  ctx.pointAnchor=ctx.sampling=null
  const previousSky=ctx.s.sky
  data.cursor=index
  ctx.s={...defaults(),...copySettings(data.history[index].settings)}
  if(ctx.mode==='masks'&&ctx.s.sky&&!previousSky){
    ctx.maskIndex=ctx.s.sky.mask
    ctx.skyTool='move'
    ctx.showMask=false
  }
  save();refresh();ctx.thumb()
}

function refresh(reset=false) {
  cancelDrag()
  ctx.cancelSelection?.()
  buildPanel(ctx,reset)
  ctx.view.rebuild()
  ctx.draw()
}

function switchMode(mode,keepZoom=false) {
  cancelDrag()
  ctx.patchSource=ctx.subjectPick=null
  ctx.opticTool=mode==='retouch'?'patch':null
  ctx.healIndex=0
  ctx.mode=mode
  ctx.skyTool=mode==='masks'&&ctx.s?.sky?'move':null
  ctx.pointAnchor=null
  ctx.sampling=null
  ctx.skin=ctx.showRange=false
  $('point-pin').hidden=true
  ctx.picking=ctx.inspecting=false
  ctx.probe=null
  ctx.compare=false
  ctx.showMask=ctx.rawWarning=false
  ctx.clipping=0
  activate(mode)
  if(!keepZoom)ctx.view.fit()
  refresh(true)
}

function toggleClip(flag) {
  if(ctx.compare) $('compare').click()
  if(ctx.rawWarning){
    ctx.rawWarning=false
    if($('raw-warning'))$('raw-warning').checked=false
  }
  ctx.clipping=flag?(ctx.clipping^flag):(ctx.clipping?0:3)
  document.querySelectorAll('.clip').forEach(b=>b.setAttribute('aria-pressed',!!(ctx.clipping&+b.dataset.flag)))
  ctx.draw()
}

function setLoading(active) {
  $('busy').hidden=!active
  updateComposeButton(ctx)
}

async function select(photo) {
  if(hideSamples&&photo?.demo) {
    const mine=visiblePhotos()
    if(mine.length) photo=mine[0]
    else hideSamples=false
  }
  if(!photo||photo===ctx.photo&&$('busy').hidden) return
  cancelDrag()
  loading?.abort()
  loading=new AbortController()
  const {signal}=loading
  const token=++loadId
  setLoading(true)
  try {
    const original=await loadPhoto(library,photo,{preview:true,active:true,signal})
    await prepareMasks(photo.data?.history[photo.data.cursor].settings||{})
    if(token!==loadId) return
    ctx.setImage(original)
    ctx.photo=photo
    const first=!photo.data
    photo.data??=newEdits(photo.id)
    if(photo.thumbDirty || first&&photo.data.cursor) ctx.thumb()
    ctx.s={...defaults(),...copySettings(photo.data.history[photo.data.cursor].settings)}
    ctx.refreshProof?.()
    ctx.pointIndex=ctx.ratio=0
    ctx.maskIndex=ctx.s.sky?.mask??0
    $('filename').textContent=photo.name
    $('preview').setAttribute('aria-label',photo.name)
    $('file-menu').title=photo.name+' · '+photo.width+' × '+photo.height+' px'
    $('problem').hidden=true
    library.select(photo.id)
    gallery();save(first,{initial:true})
    ctx.refine()
    switchMode(['presets','cube'].includes(ctx.mode)?ctx.mode:'edit')
  }catch(e) {
    if(signal.aborted)return
    if(!ctx.photo) problem(e)
    else { console.error(e);notify('Could not open photo. '+e.message) }
  }finally{if(token===loadId) setLoading(false)}
}

function showMenu(visible) {
  $('menu').hidden=!visible
  $('file-menu').setAttribute('aria-expanded',visible)
}

function wire() {
  dialogs(ctx,library,select)
  connectCompose(ctx)
  setupDisplay(ctx)
  setupProof(ctx)
  setupStorage(ctx)
  $('files').accept+=','+rawAccept+',.svelo,.svelo-sidecar,.svelo-shoot,.luma,.luma-sidecar,.svelo-compose'
  $('project').onclick=async()=> (await import('./ui/project.js')).openProject(ctx)
  $('library').onclick=async()=>{
    const {openLibraryGrid}=await import('./ui/library.js')
    openLibraryGrid(ctx)
  }
  for(const key in modes) $(key).onclick=()=>{
    const keepZoom=key==='retouch'&&ctx.mode==='edit'||key==='edit'&&ctx.mode==='retouch'
    switchMode(key,keepZoom)
  }
  $('file-menu').onclick=()=>showMenu($('menu').hidden)
  document.addEventListener('click',e=>{if(!e.target.closest('#file-menu')) showMenu(false)})
  $('import').onclick=$('add').onclick=()=>$('files').click()
  $('files').onchange=e=>{addPhotos([...e.target.files],ctx);e.target.value=''}
  window.ondragover=e=>{
    if(ctx.composing)return e.preventDefault()
    if(!e.dataTransfer.types.includes('Files')||$('dialog').open) return
    e.preventDefault()
    $('drop').hidden=false
  }
  window.ondragleave=e=>{if(!e.relatedTarget) $('drop').hidden=true}
  window.ondrop=e=>{
    if(ctx.composing)return e.preventDefault()
    e.preventDefault()
    $('drop').hidden=true
    if(!$('dialog').open) addPhotos([...e.dataTransfer.files],ctx)
  }
  $('examples').onclick=()=>{
    hideSamples=!hideSamples
    try{localStorage.setItem('luma-hide-demos',hideSamples?'yes':'no')}catch{}
    if(hideSamples&&ctx.photo.demo) select(visiblePhotos()[0])
    else gallery()
  }
  $('photos').onclick=async e=>{
    const b=e.target.closest('button')
    if(!b)return
    const photo=visiblePhotos()[b.dataset.index]
    const resume=e.target.closest('.has-layers')
    await select(photo)
    if(resume&&photo===ctx.photo)ctx.compose()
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
    cancelDrag()
    clipboard=styleFrom(ctx.s)
    $('paste').disabled=false
    notify('Settings copied. Crops and masks stay with each photo.')
  }
  $('paste').disabled=true
  $('paste').onclick=()=>{
    cancelDrag()
    try {applyStyle(ctx.s,clipboard)}
    catch(error){return notify(error.message,5500)}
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
  if(ctx.composing||$('dialog').open||!ctx.photo||e.target.matches('input[type=text],input[type=number],textarea,option')) return
  const key=e.key.toLowerCase()
  const mod=e.metaKey||e.ctrlKey
  if(findShortcut(e)){
    if(!$('busy').hidden)return
    cancelDrag()
    showMenu(false)
    return developSearch(ctx)
  }
  if(e.target.matches('select,input[type=range]')&&key.startsWith('arrow')) return
  if(e.target.matches('select')&&!mod&&!e.altKey&&key.length===1) return
  if((key==='escape'||mod&&['y','z'].includes(key))&&cancelDrag()){
    e.preventDefault()
    return
  }
  if(!mod&&e.shiftKey&&key==='c')return ctx.compose()
  if(!mod&&key==='q'){
    if(e.altKey||e.repeat)return
    if(ctx.mode==='retouch')return $('done').click()
    if($('studio').classList.contains('expanded'))$('full').click()
  }
  const shortcuts=mod?{z:e.shiftKey?'redo':'undo',y:'redo',e:'export',o:'import',c:'copy',v:'paste'}:
    {...tools,b:'library',f:'full',c:'compare',g:'film','+':'plus','=':'plus','-':'minus','?':'keys'}
  if(mod&&(key==='s'||Object.hasOwn(shortcuts,key)))cancelDrag()
  if(Object.hasOwn(shortcuts,key)){
    e.preventDefault()
    if(key==='?') showShortcuts()
    else $(shortcuts[key]).click()
  }else if(mod&&key==='s'){e.preventDefault();$('project').click()}
  else if(key==='['||key===']')resizeBrush(ctx,e)
  else if(mod||e.altKey) return
  else if(/^[0-5]$/.test(key)) rating(+key)
  else if(key==='o'&&!e.repeat)toggleSelectionView(e.shiftKey)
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
    else if(ctx.mode==='retouch') $('done').click()
    else if(ctx.opticTool){ctx.opticTool=null;ctx.refresh()}
    else if(ctx.cancelSelection)ctx.cancelSelection()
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
  setLoading(false)
}

async function boot() {
  setLoading(true)
  const [db,renderer]=await Promise.all([openLibrary(message=>notify(message,7000)),createRenderer($('preview'))])
  library=db
  Object.assign(ctx,connectPreview(ctx,renderer,library),{engine:renderer.engine})
  ctx.display=renderer.display
  ctx.highPrecision=renderer.highPrecision
  ctx.exportImage=renderer.exportImage
  ctx.bakeColor=renderer.bakeColor
  ctx.sampleBase=renderer.sampleBase
  ctx.addBitmapMask=(...args)=>addBitmapMask(ctx,...args)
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
  const url=new URL(location.href)
  const example=url.searchParams.get('example')
  if(example){
    url.searchParams.delete('example')
    history.replaceState(null,'',url)
    if(['compose','type','cutout','remove'].includes(example))return composeExample(ctx,example)
    const {openExample}=await import('./ui/project.js')
    await openExample(ctx,example)
  }
}
boot().catch(problem)
