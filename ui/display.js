import {$,notify} from './shell.js'
import {histogramSpace} from './histogram.js'

const modes=['auto','srgb','display-p3']
const names=['Auto','sRGB','Display P3']
const storageKey='luma-preview-space'
let display

export function sampleColor(rgb,space) {
  return space==='display-p3'
    ? 'color(display-p3 '+rgb.map(v=>v/255).join(' ')+')'
    : 'rgb('+rgb.join(',')+')'
}

function status() {
  if(!display.supported)return 'Using sRGB. This browser could not verify a Display P3 preview.'
  if(display.space==='display-p3')return display.wideScreen
    ? 'Previewing in Display P3.'
    : 'Previewing in Display P3. This screen may limit some colors.'
  return display.mode==='auto'?'Using sRGB. This screen does not report P3 support.':'Previewing in sRGB.'
}

function choose(mode) {
  display.set(mode)
  try {localStorage.setItem(storageKey,display.mode)}
  catch {notify('Preview preference applied for this session only.');return}
  if(!$('dialog').open&&mode==='display-p3'&&(!display.supported||!display.wideScreen))notify(status(),1800)
}

function updateSettings(){
  if(!$('display-status'))return
  $('display-status').textContent=status()
  for(const [i,b] of Array.from($('display-tabs').children).entries()){
    b.classList.toggle('active',display.mode===modes[i])
    b.setAttribute('aria-pressed',display.mode===modes[i])
    b.disabled=i===2&&!display.supported
  }
}

export function previewMenu(id){
  const select=document.createElement('select')
  select.id=id
  select.setAttribute('aria-label','Preview color space')
  for(const [i,value] of modes.entries())select.add(new Option(names[i],value))
  select.onchange=()=>choose(select.value)
  return select
}

export function setupDisplay(ctx) {
  display=ctx.display
  const badge=document.createElement('div')
  badge.id='display-badge'
  const select=previewMenu('preview-space')
  badge.append(document.createElement('span'),select)
  $('stars').before(badge)
  display.onchange=()=>{
    const wide=display.space==='display-p3'
    badge.firstChild.textContent=wide?'P3':'sRGB'
    badge.classList.toggle('wide',wide)
    select.title='Preview color space · '+status()
    select.setAttribute('aria-description',status())
    select.value=display.mode
    select.options[2].disabled=!display.supported
    updateSettings()
    histogramSpace(display.space)
    ctx.draw()
  }
  let stored
  try {stored=localStorage.getItem(storageKey)}catch{}
  display.set(stored)
}

export function displayPreferences(parent) {
  if(!display)return
  parent.innerHTML='<h3>Preview color space</h3><div id="display-tabs" class="tabs"></div><p id="display-status" class="hint" role="status"></p>'
  for(const [i,name] of names.entries()){
    const b=document.createElement('button')
    b.textContent=name
    b.onclick=()=>choose(modes[i])
    $('display-tabs').append(b)
  }
  updateSettings()
}
