import {currentFilm,filmLooks,filmGrade} from '../lib/film-looks.js'
import {slider} from './controls.js'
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
  const base=styleFrom(ctx.s)
  const films=filmLooks.map(look=>[look.name,{...base,...filmGrade(look)}])
  const presets=[...saved,...films,...builtins]
  const active=currentFilm(ctx.s)
  const strength=document.createElement('div')
  strength.className='film-strength'
  function intensity(look,amount,print=false){
    strength.replaceChildren()
    const state={amount}
    slider(strength,ctx,state,'amount',{
      name:'Look intensity',label:'Film · '+look.name,reset:100,
      onInput:value=>Object.assign(ctx.s,filmGrade(look,value,print)),
    })
    const label=document.createElement('label')
    label.className='row film-print'
    label.title='Shape the shadows and highlights with editable RGB curves.'
    label.innerHTML='<span>Film print curves</span><input type="checkbox">'
    const toggle=label.lastElementChild
    toggle.checked=print
    toggle.onchange=()=>{
      print=toggle.checked
      Object.assign(ctx.s,filmGrade(look,state.amount,print))
      ctx.commit((print?'Print curves · ':'Film · ')+look.name)
      ctx.draw()
    }
    strength.append(label)
  }
  if(active)intensity(active.look,active.amount,active.print)
  else strength.innerHTML='<p class="hint">Replaces curves, color mixer, grading and LUT. Keeps light and white balance.</p>'
  function heading(name){
    const title=document.createElement('h3')
    title.textContent=name
    list.append(title)
  }
  if(saved.length)heading('My presets')
  const canvases=[]
  presets.forEach(([name,settings],i)=>{
    const film=filmLooks[i-saved.length]
    if(i===saved.length){
      heading('Film & street')
      list.append(strength)
    }
    if(i===saved.length+films.length)heading('Essentials')
    const row=document.createElement('div')
    row.innerHTML=`<button class="style"><canvas width="240" height="144"></canvas><span>${escape(name)}</span></button>`
    const current=ctx.photo.data.history[ctx.photo.data.cursor]
    if(film)row.firstChild.title=film.description
    const chosen=film?active?.look===film:!active&&historyLabel(current.label,saved)==='Preset · '+name
    row.firstChild.classList.toggle('chosen',chosen)
    row.firstChild.setAttribute('aria-pressed',String(chosen))
    canvases.push(row.querySelector('canvas'))
    row.firstChild.onclick=()=>{
      if(film){
        Object.assign(ctx.s,filmGrade(film))
        ctx.commit('Film · '+name)
        intensity(film,100)
        list.querySelectorAll('button.style').forEach(b=>{
          b.classList.toggle('chosen',b===row.firstChild)
          b.setAttribute('aria-pressed',String(b===row.firstChild))
        })
        return
      }
      try {applyStyle(ctx.s,styleFrom({...defaults(),...settings}))}
      catch(error){return ctx.notify(error.message,5500)}
      ctx.commit('Preset · '+name)
      ctx.refresh()
      panel.querySelectorAll('button.style')[i]?.focus({preventScroll:true})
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
