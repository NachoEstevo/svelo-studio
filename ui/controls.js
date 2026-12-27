import {clamp} from './shell.js'

const limits = {
  exposure:[-5,5,.01], straighten:[-45,45,.1], grain:[0,100], sharpen:[0,100],radius:[.5,3,.1],masking:[0,100],
  denoise:[0,100], feather:[0,100], hue:[0,360], amount:[0,100]
}
const labels = {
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
  // A logarithmic track gives low color temperatures room for precise edits.
  function fromTrack(){
    const v=range.valueAsNumber
    return opts.log?min*(max/min)**((v-min)/(max-min)):v
  }
  function sync() {
    const value=target[key]
    field.value=format(value)
    range.value=opts.log?min+(max-min)*Math.log(value/min)/Math.log(max/min):value
    if(opts.log)range.setAttribute('aria-valuetext',value+' K')
    const pos=100*(value-min)/(max-min)
    const start=100*(reset-min)/(max-min)
    row.style.setProperty('--lo',Math.min(start,pos)+'%')
    row.style.setProperty('--hi',Math.max(start,pos)+'%')
    row.classList.toggle('touched',value!==reset)
  }
  function update(value,done) {
    const next=Number(clamp(value,min,max).toFixed(digits))
    target[key]=next
    sync()
    opts.onInput?.(next)
    ctx.draw()
    if(done) ctx.commit(opts.label||name)
  }
  if(opts.log)range.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    const direction=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1
    update(target[key]+direction*(e.shiftKey?100:10),true)
  }
  range.oninput=()=>update(fromTrack(),false)
  range.onchange=()=>update(fromTrack(),true)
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
