import {historyLabel} from '../lib/history.js'
import {defaults,styleFrom,applyStyle} from '../lib/settings.js'
import {$,escape,modal} from './shell.js'
import {button,icon} from './icons.js'

const builtins=[
  ['Natural',{shadows:21,highlights:-18,contrast:9,vibrance:16,sharpen:18}],
  ['Amber film',{grading:[[202,34,0],[28,12,0],[43,46,0]],contrast:24,shadows:14,blacks:-8,grain:12,saturation:-18}],
  ['Soft portrait',{temperature:14,tint:7,highlights:-24,shadows:15,blacks:12,contrast:11,grain:14,saturation:-14}],
  ['Alpine',{vibrance:25,clarity:25,texture:18,shadows:28,highlights:-9,contrast:21,temperature:-10}],
  ['Midnight',{exposure:-.4,contrast:18,temperature:-22,vibrance:-18,grading:[[225,36,-8],[218,22,0],[36,26,0]],vignette:-28}],
  ['Silver',{saturation:-100,contrast:27,sharpen:24,texture:32,highlights:-19,shadows:7,grain:18}],
  ['Desert',{vibrance:14,blacks:-8,highlights:-22,contrast:20,temperature:32,shadows:18,vignette:-16}],
  ['Matte',{contrast:19,highlights:-14,blacks:17,grading:[[160,20,0],[18,10,0],[45,24,0]],saturation:-23,grain:22}],
]
let saved=[]
try{saved=JSON.parse(localStorage.getItem('luma-styles')||'[]')}catch{}

export const presetUsesCube=id=>saved.some(([,style])=>style.lutId===id)

function persist(styles,ctx) {
  try {
    localStorage.setItem('luma-styles',JSON.stringify(styles))
    saved=styles
    ctx.refresh()
  }catch{ctx.notify('Could not save this preset. Check browser storage.')}
}

export function restorePresets(items,ctx) {
  persist([...items,...saved],ctx)
}

function saveStyle(ctx) {
  modal('Save preset',`<form id="style-form">
    <label>Name<input required maxlength="40" id="style-name" placeholder="My preset" autofocus></label>
    <p class="hint">Includes global color, LUT, detail and effects. Each photo keeps its crop and masks.</p>
    <button class="primary">Save</button></form>`)
  $('style-form').onsubmit=e=>{
    e.preventDefault()
    const name=$('style-name').value.trim()
    if(!name) return
    $('dialog').close()
    persist([[name,styleFrom(ctx.s)],...saved],ctx)
  }
}

export function stylesPanel(panel,ctx) {
  panel.innerHTML=`<div class="content">${button('save-style','Save preset','plus','Save preset','outline')}
    <div id="styles"></div></div>`
  $('save-style').onclick=()=>saveStyle(ctx)
  const list=$('styles')
  const presets=[...saved,...builtins]
  const canvases=[]
  presets.forEach(([name,settings],i)=>{
    const row=document.createElement('div')
    row.innerHTML=`<button class="style"><canvas width="240" height="144"></canvas><span>${escape(name)}</span></button>`
    const current=ctx.photo.data.history[ctx.photo.data.cursor]
    row.firstChild.classList.toggle('chosen',historyLabel(current.label,saved)==='Preset · '+name)
    canvases.push(row.querySelector('canvas'))
    row.firstChild.onclick=()=>{
      try {applyStyle(ctx.s,styleFrom({...defaults(),...settings}))}
      catch(error){return ctx.notify(error.message,5500)}
      ctx.commit('Preset · '+name)
      list.querySelectorAll('button.style').forEach(b=>b.classList.toggle('chosen',b===row.firstChild))
    }
    if(i<saved.length) {
      const remove=document.createElement('button')
      remove.title='Delete preset'
      remove.innerHTML=icon('trash',14)
      remove.onclick=()=>{
        modal('Delete preset',`<p>Delete “${escape(name)}”?</p>${button('delete-style','Delete preset','trash','Delete','danger')}`)
        $('delete-style').onclick=()=>{ $('dialog').close();persist(saved.filter((_,n)=>i!==n),ctx) }
      }
      row.append(remove)
    }
    list.append(row)
  })
  ctx.previewStyles(presets,canvases,list)
}

export function historyPanel(panel,ctx) {
  const {history,cursor}=ctx.photo.data
  panel.innerHTML='<div class="content"><div id="events"></div></div>'
  history.forEach(({label},i)=>{
    const b=document.createElement('button')
    b.innerHTML=`<span>${String(i+1).padStart(2,'0')}</span><span>${escape(historyLabel(label,saved))}</span>${i===cursor?icon('check',16):''}`
    b.classList.toggle('active',i===cursor)
    b.classList.toggle('future',i>cursor)
    b.onclick=()=>ctx.jump(i)
    $('events').prepend(b)
  })
}
