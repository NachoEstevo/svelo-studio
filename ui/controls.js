import {clamp} from './shell.js'

const limits = {
  exposure:[-5,5,.01], straighten:[-45,45,.1], grain:[0,100], sharpen:[0,100],
  denoise:[0,100], feather:[0,100], hue:[0,360], amount:[0,100]
}
const labels = {
  exposure:'Exposición',contrast:'Contraste',highlights:'Iluminaciones',shadows:'Sombras',
  whites:'Blancos',blacks:'Negros',temperature:'Temperatura',tint:'Matiz',vibrance:'Intensidad',
  saturation:'Saturación',sharpen:'Enfoque',denoise:'Reducción de ruido',texture:'Textura',
  clarity:'Claridad',dehaze:'Borrar neblina',vignette:'Viñeta',grain:'Grano',straighten:'Enderezar',
  feather:'Desvanecer',balance:'Equilibrio',hue:'Tono',amount:'Saturación',
}

export function slider(parent,ctx,target,key,opts={}) {
  const name=opts.name || labels[key]
  const [min,max,step=1]=opts.range||limits[key]||[-100,100]
  const digits=step===.01?2:step===.1?1:0
  const row=document.createElement('div')
  row.className='slider '+(opts.cls||key)
  const attrs=`min="${min}" max="${max}" step="${step}"`
  row.innerHTML=`<div class="row"><span>${name}</span><input type="text" aria-label="Valor de ${name}" inputmode="decimal" spellcheck="false"></div>
    <input type="range" ${attrs} aria-label="${name}">`
  const [field,range]=row.querySelectorAll('input')
  if(opts.track) row.style.setProperty('--track',opts.track)
  const format=value=>(value>0&&min<0?'+':'')+value.toFixed(digits)+(key==='straighten'?'°':'')
  function sync() {
    const value=target[key]
    field.value=format(value)
    range.value=value
    const pos=100*(value-min)/(max-min)
    const start=min===0?0:50
    row.style.setProperty('--lo',Math.min(start,pos)+'%')
    row.style.setProperty('--hi',Math.max(start,pos)+'%')
    row.classList.toggle('touched',value!==(opts.reset||0))
  }
  function update(value,done) {
    const next=Number(clamp(value,min,max).toFixed(digits))
    target[key]=next
    sync()
    opts.onInput?.(next)
    ctx.draw()
    if(done) ctx.commit(opts.label||name)
  }
  range.oninput=()=>update(range.valueAsNumber,false)
  range.onchange=()=>update(range.valueAsNumber,true)
  field.onfocus=()=>{field.value=target[key];field.select()}
  field.onkeydown=e=>{
    if(e.key==='Enter') field.blur()
    if(e.key==='Escape') { field.value=target[key];field.blur() }
    if(e.key==='ArrowUp'||e.key==='ArrowDown') {
      e.preventDefault()
      const current=parseFloat(field.value)||0
      update(current+(e.key==='ArrowUp'?1:-1)*step*(e.shiftKey?10:1),true)
      field.value=target[key]
    }
  }
  field.onblur=()=>{
    const value=parseFloat(field.value.replace(',','.'))
    if(Number.isFinite(value)&&value!==target[key]) update(value,true)
    else sync()
  }
  row.ondblclick=e=>{if(e.target!==field) update(opts.reset||0,true)}
  row.querySelector('span').title='Doble clic para restablecer'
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
    b.onclick=()=>{ Array.from(row.children).forEach(n=>n.classList.toggle('chosen',n===b));change(i) }
    row.append(b)
  }
  parent.append(row)
}
