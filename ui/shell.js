import {icon,button} from './icons.js'
export const $ = id => document.getElementById(id)
export const modes = {edit:'Edit',point:'Point Color',crop:'Crop',masks:'Masks',retouch:'Retouch',presets:'Presets',cube:'LUTs',history:'History'}
export const tools = {e:'edit',d:'point',r:'crop',m:'masks',q:'retouch',p:'presets',l:'cube',h:'history'}
export const modKey = /Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'
export {clamp} from '../lib/settings.js'
export const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let timer
export function notify(text, delay=3000) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => $('toast').hidden = true,delay)
}

export function mount() {
  $('studio').innerHTML = `
  <header>
    <div class="head-group">
      <a href="/guide/" class="brand" target="_blank" rel="noopener" title="Studio guide" aria-label="Svelo studio guide">Svelo</a>
      <i class="divider"></i>
      ${button('import','Import photos ('+modKey+' O)','plus','<span>Import</span>','outline')}
      ${button('library','Photo library (B)','grid','','',19)}
      ${button('compose-open','Compose with layers (Shift C)','layers','<span>Compose</span>','',18)}
    </div>
    <div class="head-group end">
      <div class="actions">
        ${button('undo','Undo ('+modKey+' Z)','undo','', '',19)}
        ${button('redo','Redo (Shift '+modKey+' Z)','redo','', '',19)}
        ${button('settings','Studio settings','settings','','',18)}
      </div>
      ${button('export','Export photo ('+modKey+' E)','export','<span>Export</span>','primary')}
    </div>
  </header>
  <nav aria-label="Tools">
    <div id="switcher">
      <i id="hover-track"></i><i id="active-track"></i>
      ${Object.entries(tools).map(([key,id])=>button(id,modes[id]+' ('+key.toUpperCase()+')',id==='retouch'?'repair':id,'<span>'+(id==='point'?'Point':modes[id])+'</span>','tool',19)).join('')}
    </div>
  </nav>
  <main>
    <section id="stage" aria-label="Photo preview">
      <div id="surface"><canvas id="preview" role="img"></canvas><div id="overlay"></div><i id="probe-pin" hidden></i><i id="point-pin" hidden></i></div>
      <div id="busy" hidden></div>
      <div id="import-status" role="status" hidden><span></span><button id="stop-import" title="Stop after current photo">Stop</button></div>
      <div id="problem" hidden></div>
      <div id="before" hidden>Original</div>
    </section>
    <div id="tools">
      <div class="tool-group">
        ${button('film','Toggle filmstrip (G)','film','','',20)}
        <i class="divider"></i>
        <div class="filename">
          <button id="file-menu" aria-label="Photo options" aria-expanded="false"><span id="filename"></span>${icon('down',14)}</button>
          <div id="menu" hidden class="popover">
            ${button('import-folder','Open a folder as an album','folder','Open folder')}
            ${button('project','Open or save a project','folder','Projects')}
            ${button('proof','Soft proofing','print','Soft proofing')}
            ${button('info','Photo information','info','Photo information')}
            ${button('copy','Copy settings','copy','Copy settings')}
            ${button('paste','Paste settings','paste','Paste settings')}
            ${button('examples','Toggle samples','eye','<span></span>')}
            ${button('remove','Remove from studio','trash','Remove photo','danger')}
          </div>
        </div>
      </div>
      <div class="tool-group zoom">
        ${button('minus','Zoom out (-)','minus')}
        <div class="zoom-choice"><div id="zoom-label"><span>Fit</span>${icon('down',14)}</div>
          <select id="zoom" aria-label="Zoom">${[0,25,50,75,100,150,200,300,400].map(n=>`<option value="${n}">${n?n+'%':'Fit'}</option>`).join('')}</select>
        </div>
        ${button('plus','Zoom in (+)','plus')}
      </div>
      <div class="tool-group end">
        <div id="stars" aria-label="Photo rating">${[1,2,3,4,5].map(n=>button('star'+n,n+(n===1?' star':' stars'),'star','','',17)).join('')}</div>
        <i class="divider"></i>
        ${button('compare','Compare before and after (C)','compare','','',20)}
        ${button('full','Focus mode (F)','full','','',19)}
      </div>
    </div>
    <section id="strip" aria-label="Filmstrip">
      <button id="album" hidden title="Choose album">${icon('folder',16)}<span></span>${icon('down',14)}</button>
      <div id="photos"></div>
      ${button('add','Add photos','plus','','',23)}
    </section>
  </main>
  <aside aria-label="Adjustments">
    <div id="panel-title"></div>
    <div id="inspection" hidden></div>
    <div id="panel"></div>
  </aside>`
  const group=$('switcher')
  group.onpointermove=e=>{
    const tool=e.target.closest('button')
    const track=$('hover-track')
    track.classList.toggle('show',!!tool&&!tool.classList.contains('active'))
    if(tool) track.style.transform='translateX('+tool.offsetLeft+'px)'
  }
  group.onpointerleave=()=>$('hover-track').classList.remove('show')
}

export function activate(mode) {
  $('hover-track').classList.remove('show')
  for(const id in modes) {
    $(id).classList.toggle('active',id===mode)
    $(id).setAttribute('aria-pressed',id===mode)
  }
  $('switcher').style.setProperty('--index',Object.keys(modes).indexOf(mode))
}

export function modal(title, html, cls='') {
  const dialog = $('dialog')
  dialog.className=cls
  dialog.setAttribute('aria-labelledby','dialog-heading')
  dialog.innerHTML = `<div class="row"><h2 id="dialog-heading">${escape(title)}</h2>${button('close','Close','x')}</div>${html}`
  $('close').onclick = () => dialog.close()
  dialog.onclick = e => {
    const r=dialog.getBoundingClientRect()
    if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) dialog.close()
  }
  if(!dialog.open) dialog.showModal()
}

// Retiring a panel can remove its controls before lostpointercapture.
// Finish the gesture once, while its original settings are still active.
let interrupt
export const dragActive=()=>!!interrupt
export function cancelDrag() {
  if(!interrupt)return false
  interrupt()
  return true
}

export function trackDrag(cancel) {
  cancelDrag()
  interrupt=cancel
  // A native slider can fire change on Tab before the pointer is up.
  const leave=e=>{if(e.key==='Tab')cancel()}
  window.addEventListener('keydown',leave,true)
  window.addEventListener('blur',cancel)
  return ()=>{
    window.removeEventListener('blur',cancel)
    window.removeEventListener('keydown',leave,true)
    if(interrupt===cancel)interrupt=null
  }
}

export function drag(node, start) {
  node.onpointerdown = e => {
    if(e.button!==0||!e.isPrimary||interrupt)return
    // We prevent the normal focus transfer below. Finish a typed value
    // before the tool snapshots it, and release any focused mode button.
    document.activeElement?.blur?.()
    if(!node.isConnected)return
    const handlers=start(e)
    if(!handlers)return
    e.preventDefault()
    const id=e.pointerId
    node.setPointerCapture(id)
    const stop=trackDrag(()=>finish(true))
    function finish(cancelled) {
      stop()
      node.onpointermove=node.onpointerup=node.onpointercancel=node.onlostpointercapture=null
      if(node.hasPointerCapture(id))node.releasePointerCapture(id)
      handlers.end?.(cancelled)
    }
    node.onpointermove=ev=>{if(ev.pointerId===id)handlers.move(ev)}
    node.onpointerup=ev=>{if(ev.pointerId===id)finish(false)}
    node.onpointercancel=node.onlostpointercapture=ev=>{if(ev.pointerId===id)finish(true)}
  }
}
