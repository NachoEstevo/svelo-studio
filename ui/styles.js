import {defaults,styleFrom} from '../lib/settings.js'
import {$,escape,modal} from './shell.js'
import {button,icon} from './icons.js'

const builtins=[
  ['Natural',{shadows:21,highlights:-18,contrast:9,vibrance:16,sharpen:18}],
  ['Cine ámbar',{grading:[[202,34,0],[28,12,0],[43,46,0]],contrast:24,shadows:14,blacks:-8,grain:12,saturation:-18}],
  ['Portra',{temperature:14,tint:7,highlights:-24,shadows:15,blacks:12,contrast:11,grain:14,saturation:-14}],
  ['Alpino',{vibrance:25,clarity:25,texture:18,shadows:28,highlights:-9,contrast:21,temperature:-10}],
  ['Medianoche',{exposure:-.4,contrast:18,temperature:-22,vibrance:-18,grading:[[225,36,-8],[218,22,0],[36,26,0]],vignette:-28}],
  ['Plata',{saturation:-100,contrast:27,sharpen:24,texture:32,highlights:-19,shadows:7,grain:18}],
  ['Desierto',{vibrance:14,blacks:-8,highlights:-22,contrast:20,temperature:32,shadows:18,vignette:-16}],
  ['Mate',{contrast:19,highlights:-14,blacks:17,grading:[[160,20,0],[18,10,0],[45,24,0]],saturation:-23,grain:22}],
]
let saved=[]
try{saved=JSON.parse(localStorage.getItem('luma-styles')||'[]')}catch{}

function persist(styles,ctx) {
  try {
    localStorage.setItem('luma-styles',JSON.stringify(styles))
    saved=styles
    ctx.refresh()
  }catch{ctx.notify('No hay espacio para guardar el estilo.')}
}

function saveStyle(ctx) {
  modal('Guardar estilo',`<form id="style-form">
    <label>Nombre<input required maxlength="40" id="style-name" placeholder="Mi estilo" autofocus></label>
    <p class="hint">Incluye los ajustes de luz, color, detalle y efectos. Conserva el encuadre y las máscaras de cada foto.</p>
    <button class="primary">Guardar</button></form>`)
  $('style-form').onsubmit=e=>{
    e.preventDefault()
    const name=$('style-name').value.trim()
    if(!name) return
    $('dialog').close()
    persist([[name,styleFrom(ctx.s)],...saved],ctx)
  }
}

export function stylesPanel(panel,ctx) {
  panel.innerHTML=`<div class="content">${button('save-style','Guardar estilo','plus','Guardar estilo','outline')}
    <div id="styles"></div></div>`
  $('save-style').onclick=()=>saveStyle(ctx)
  const list=$('styles')
  const presets=[...saved,...builtins]
  const canvases=[]
  presets.forEach(([name,settings],i)=>{
    const row=document.createElement('div')
    row.innerHTML=`<button class="style"><canvas width="240" height="144"></canvas><span>${escape(name)}</span></button>`
    canvases.push(row.querySelector('canvas'))
    row.firstChild.onclick=()=>{
      Object.assign(ctx.s,styleFrom({...defaults(),...settings}))
      ctx.commit('Estilo · '+name)
      list.querySelectorAll('button.style').forEach(b=>b.classList.toggle('chosen',b===row.firstChild))
    }
    if(i<saved.length) {
      const remove=document.createElement('button')
      remove.title='Eliminar estilo'
      remove.innerHTML=icon('trash',14)
      remove.onclick=()=>{
        modal('Eliminar estilo',`<p>¿Querés eliminar «${escape(name)}»?</p>${button('delete-style','Eliminar estilo','trash','Eliminar','danger')}`)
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
    b.innerHTML=`<span>${String(i+1).padStart(2,'0')}</span><span>${escape(label)}</span>${i===cursor?icon('check',16):''}`
    b.classList.toggle('active',i===cursor)
    b.classList.toggle('future',i>cursor)
    b.onclick=()=>ctx.jump(i)
    $('events').prepend(b)
  })
}
