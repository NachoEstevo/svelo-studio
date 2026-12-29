import {clamp,trackDrag,cancelDrag,dragActive} from './shell.js'
import {wheelSize} from './wheel.js'

const limits = {
  exposure:[-5,5,.01], straighten:[-45,45,.1], grain:[0,100], sharpen:[0,100],radius:[.5,3,.1],masking:[0,100],
  denoise:[0,100], feather:[0,100], hue:[0,360], amount:[0,100]
}
export const labels = {
  exposure:'Exposure',contrast:'Contrast',highlights:'Highlights',shadows:'Shadows',
  whites:'Whites',blacks:'Blacks',temperature:'Temperature',tint:'Tint',vibrance:'Vibrance',
  saturation:'Saturation',sharpen:'Sharpening',denoise:'Noise reduction',texture:'Texture',
  clarity:'Clarity',dehaze:'Dehaze',vignette:'Vignette',grain:'Grain',straighten:'Straighten',
  radius:'Radius',masking:'Edge masking',feather:'Feather',balance:'Balance',hue:'Hue',amount:'Saturation',
}

export function slider(parent,ctx,target,key,opts={}) {
  const name=opts.name || labels[key]
  const [min,max,step=1]=opts.range||limits[key]||[-100,100]
  const reset=opts.reset??(key==='radius'?1:0)
  const digits=step===.01?2:step===.1?1:0
  const row=document.createElement('div')
  row.className='slider '+(opts.cls||key)
  const attrs=`min="${min}" max="${max}" step="${step}"`
  row.innerHTML=`<div class="row"><span>${name}</span><input type="text" aria-label="${name} value" inputmode="decimal" spellcheck="false"></div>
    <input type="range" ${attrs} aria-label="${name}">`
  const [field,range]=row.querySelectorAll('input')
  if(opts.track) row.style.setProperty('--track',opts.track)
  const format=value=>(value>0&&min<0?'+':'')+value.toFixed(digits)+(key==='straighten'?'°':'')
  // Leave more room for small widths and low color temperatures.
  const log=(opts.log||opts.brushWidth)&&max>min
  const position=value=>log?Math.log(value/min)/Math.log(max/min):(value-min)/(max-min||1)
  function fromTrack(){
    const v=range.valueAsNumber
    return log?min*(max/min)**((v-min)/(max-min)):v
  }
  function sync() {
    const value=target[key]
    field.value=format(value)
    range.value=log?min+(max-min)*position(value):value
    if(log)range.setAttribute('aria-valuetext',value+(key==='kelvin'?' K':key==='size'?'%':' px'))
    const pos=100*position(value)
    const start=100*position(reset)
    row.style.setProperty('--lo',Math.min(start,pos)+'%')
    row.style.setProperty('--hi',Math.max(start,pos)+'%')
    row.classList.toggle('touched',value!==reset)
  }
  let remainder=0
  function update(value,done,group) {
    remainder=0
    const next=Number(clamp(value,min,max).toFixed(digits))
    target[key]=next
    sync()
    opts.onInput?.(next,done)
    ctx.draw()
    if(done) ctx.commit(opts.label||name,group)
  }
  if(opts.brushWidth||opts.wheelWidth){
    let gesture,previous=-Infinity
    range.dataset.wheelWidth=''
    range.addEventListener('wheel-brush',e=>{
      if(e.timeStamp-previous>300)gesture={}
      previous=e.timeStamp
      const next=wheelSize(target[key]+remainder,e.detail,range)
      if(Math.abs(next-target[key])>=step/2)update(next,true,gesture)
      remainder=next-target[key]
    })
  }
  if(opts.brushWidth){
    range.setAttribute('aria-keyshortcuts','[ ]')
    range.dataset.brushWidth=''
    range.addEventListener('resize-brush',e=>{
      const value=target[key]
      // Roughly five steps per doubling, with single steps near minimum.
      const delta=Math.max(step,Math.round(value*.15/step)*step)
      update(value+e.detail*delta,true)
    })
  }
  if(log)range.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    const direction=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1
    const amount=key==='kelvin'?10:step
    update(target[key]+direction*amount*(e.shiftKey?10:1),true)
  }
  // WebKit can remove a slider without a change event if a shortcut
  // replaces the panel mid-drag. Restore it before detaching the control.
  let cancelled=false,touched=false,held=false
  range.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||held)return
    cancelDrag()
    const initial=target[key],startPosition=range.value,restore=opts.rollback?.()
    cancelled=false
    touched=false
    held=true
    const stop=trackDrag(cancel)
    function finish(ev){
      if(ev.type!=='blur'&&ev.pointerId!==e.pointerId)return
      // Returning to the same displayed value need not fire change. Restore
      // the original radius, sample fit or coupled range that input altered.
      // A logarithmic track can also round two values to one thumb position.
      const unchanged=target[key]===initial||range.value===startPosition
      if(!cancelled&&(ev.type!=='pointerup'||(touched&&unchanged)))cancel()
      held=false
      stop()
      window.removeEventListener('pointerup',finish,true)
      window.removeEventListener('pointercancel',finish,true)
      window.removeEventListener('blur',finish)
    }
    function cancel(){
      // The native thumb can keep emitting input until pointerup after Esc.
      stop()
      cancelled=true
      target[key]=initial
      if(restore)restore()
      else opts.onInput?.(initial)
      sync()
      ctx.draw()
    }
    window.addEventListener('pointerup',finish,true)
    window.addEventListener('pointercancel',finish,true)
    window.addEventListener('blur',finish)
  }
  range.addEventListener('keydown',e=>{
    if(!e.key.startsWith('Arrow')&&!['Home','End','PageUp','PageDown'].includes(e.key))return
    if(held||dragActive()){
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    cancelled=false
  },true)
  range.oninput=()=>{
    if(cancelled)return sync()
    touched=true
    update(fromTrack(),false)
  }
  range.onchange=()=>cancelled?sync():update(fromTrack(),true)
  field.onfocus=()=>{field.value=target[key];field.select()}
  field.onkeydown=e=>{
    if(e.key==='Enter') field.blur()
    if(e.key==='Escape') { field.value=target[key];field.blur() }
    if(e.key==='ArrowUp'||e.key==='ArrowDown') {
      e.preventDefault()
      const current=parseFloat(field.value.replace(',','.'))||0
      update(current+(e.key==='ArrowUp'?1:-1)*step*(e.shiftKey?10:1),true)
      field.value=target[key]
    }
  }
  field.onblur=()=>{
    const value=field.value.trim()?Number(field.value.replace(',','.')):NaN
    if(Number.isFinite(value)&&value!==target[key]) update(value,true)
    else sync()
  }
  row.ondblclick=e=>{if(e.target!==field) update(reset,true)}
  row.querySelector('span').title='Double-click to reset'
  sync()
  parent.append(row)
  return sync
}

export function tabs(parent,items,initial,change) {
  const bar=document.createElement('div')
  bar.className='tabs'
  for(const [i,label] of items.entries()) {
    const b=document.createElement('button')
    b.textContent=label
    b.classList.toggle('active',i===initial)
    b.onclick=()=>{ Array.from(bar.children).forEach(n=>n.classList.toggle('active',n===b));change(i) }
    bar.append(b)
  }
  parent.append(bar)
}

export function swatches(parent,items,initial,change) {
  const row=document.createElement('div')
  row.className='swatches'
  for(const [i,[name,color]] of items.entries()) {
    const b=document.createElement('button')
    b.title=name
    b.setAttribute('aria-label',name)
    b.style.setProperty('--color',color)
    b.classList.toggle('chosen',i===initial)
    b.setAttribute('aria-pressed',i===initial)
    b.onclick=()=>{ Array.from(row.children).forEach(n=>{n.classList.toggle('chosen',n===b);n.setAttribute('aria-pressed',n===b)});change(i) }
    row.append(b)
  }
  parent.append(row)
}
