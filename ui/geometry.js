import {dragCrop, fitCrop, newMask, orientedRatio, transform} from '../lib/geo.js'
import {full} from '../lib/settings.js'
import {dimensions} from '../render/geometry.js'
import {button, icon} from './icons.js'
import {slider} from './controls.js'
import {clamp, drag} from './shell.js'

const orientation = {
  left:['Girar 90° a la izquierda','rotate'], right:['Girar 90° a la derecha','rotate'],
  flipX:['Voltear horizontalmente','flip'], flipY:['Voltear verticalmente','flip'],
}
const ratios = [[1,1],[5,4],[4,3],[3,2],[16,9],[2,1]]
const names = {radial:'Radial',linear:'Lineal'}

function cropPanel(panel, ctx) {
  const {s,photo} = ctx
  const aspect = orientedRatio(photo,s)
  if (ctx.ratio && Math.abs(s.crop.w/s.crop.h*aspect-ctx.ratio) > .0001) ctx.ratio = 0
  const choices = [['Libre',0],['Original',aspect]]
  for (const [w,h] of ratios) {
    choices.push([w+' : '+h,w/h])
    if (w!==h) choices.push([h+' : '+w,h/w])
  }
  if (ctx.ratio && !choices.some(([,v])=>Math.abs(v-ctx.ratio)<.00001)) {
    choices.push([Math.abs(aspect*ctx.ratio-1)<.00001?'Original invertida':'Personalizada',ctx.ratio])
  }
  panel.innerHTML = `<div class="content geo-panel">
    <div class="row"><label for="crop-aspect">Proporción</label><span id="crop-size"></span></div>
    <div class="row crop-choice">
      <div><select id="crop-aspect">${choices.map(([k,v])=>`<option value="${v}">${k}</option>`).join('')}</select>${icon('down',15)}</div>
      ${button('swap-aspect','Intercambiar ancho y alto','rotate','','outline')}
    </div>
    <h3>Orientación</h3>
    <div class="row geo-tools">${Object.entries(orientation).map(([k,[label,glyph]])=>
      button('geo-'+k,label,glyph,'','outline',20)).join('')}</div>
    <div id="crop-angle"></div>
    <p class="hint">Arrastrá los bordes o las esquinas para recortar. Mové el marco para ajustar el encuadre.</p>
    ${button('crop-reset','Restablecer recorte','reset','Restablecer recorte','outline',16)}
  </div>`
  const select = panel.querySelector('#crop-aspect')
  select.selectedIndex = choices.findIndex(([,v])=>Math.abs(v-ctx.ratio)<.00001)
  function apply(ratio) {
    ctx.ratio = ratio
    s.crop = fitCrop(s.crop,ratio/aspect)
    ctx.commit('Proporción de recorte')
    ctx.refresh()
  }
  select.onchange = ()=>apply(Number(select.value))
  const swap = panel.querySelector('#swap-aspect')
  const actual = s.crop.w/s.crop.h*aspect
  swap.disabled = Math.abs(actual-1)<.00001
  swap.onclick = ()=>apply(1/(s.crop.w/s.crop.h*aspect))
  for (const [key,[label]] of Object.entries(orientation)) {
    const b = panel.querySelector('#geo-'+key)
    b.classList.toggle('active',s[key]===true)
    b.onclick = ()=>{
      transform(s,key)
      if (key==='left' || key==='right') ctx.ratio = ctx.ratio ? 1/ctx.ratio : 0
      ctx.commit(label)
      ctx.refresh()
    }
  }
  slider(panel.querySelector('#crop-angle'),ctx,s,'straighten')
  panel.querySelector('#crop-reset').onclick = ()=>{
    if (s.flipX) transform(s,'flipX')
    if (s.flipY) transform(s,'flipY')
    for (let i=s.rotation; i>0; i-=90) transform(s,'left')
    s.crop = full()
    ctx.ratio = s.straighten = 0
    ctx.commit('Restablecer recorte')
    ctx.refresh()
  }
}

function masksPanel(panel,ctx) {
  const {masks,crop} = ctx.s
  ctx.maskIndex = clamp(ctx.maskIndex ?? 0,0,Math.max(0,masks.length-1))
  const current = masks[ctx.maskIndex]
  panel.innerHTML = `<div class="content geo-panel">
    <div class="row"><span>Crear máscara</span><span class="geo-count">${masks.length} / 6</span></div>
    <div class="row geo-tools create-mask">${Object.entries(names).map(([id,name])=>
      button('new-'+id,'Crear máscara '+name.toLowerCase(),id,name,'outline',20)).join('')}</div>
    <div id="mask-list"></div>
    <p class="hint">${!current ? 'Elegí una máscara para ajustar la luz y el color en una zona de la foto.'
      : current.type==='radial' ? 'Mové el centro o los bordes del óvalo. Arrastrá sobre la foto para dibujarlo de nuevo.'
      : 'Mové el centro y arrastrá los extremos para orientar el degradado.'}</p>
    <div id="mask-controls"></div>
  </div>`
  const save = label=>{ctx.commit(label);ctx.refresh()}
  for (const type in names) {
    const create = panel.querySelector('#new-'+type)
    create.disabled = masks.length>=6
    create.onclick = ()=>{
      ctx.maskIndex = masks.push(newMask(type,crop))-1
      save('Crear máscara '+names[type].toLowerCase())
    }
  }
  const list = panel.querySelector('#mask-list')
  masks.forEach((m,i)=>{
    const row = document.createElement('div')
    row.className = 'row mask-row'+(i===ctx.maskIndex?' chosen':'')
    row.innerHTML = `<button>${icon(m.type,17)} ${names[m.type]} ${i+1}</button>
      ${button('eye-'+i,(m.enabled?'Ocultar':'Mostrar')+' máscara '+(i+1),m.enabled?'eye':'hide','', '',16)}
      ${button('del-'+i,'Eliminar máscara '+(i+1),'trash','','',16)}`
    const [choose,eye,remove] = row.children
    choose.onclick = ()=>{ctx.maskIndex=i;ctx.refresh()}
    eye.onclick = ()=>{m.enabled=!m.enabled;save(m.enabled?'Mostrar máscara':'Ocultar máscara')}
    remove.onclick = ()=>{
      masks.splice(i,1)
      if (ctx.maskIndex>i) ctx.maskIndex--
      if (!masks.length) ctx.showMask = false
      save('Eliminar máscara')
    }
    list.append(row)
  })
  if (!current) return
  const controls = panel.querySelector('#mask-controls')
  controls.innerHTML = `<div class="row mask-options">
    <label><input type="checkbox" ${current.invert?'checked':''}>Invertir</label>
    <label><input type="checkbox" ${ctx.showMask?'checked':''}>Ver selección</label>
  </div>`
  const [invert,show] = controls.querySelectorAll('input')
  invert.onchange = ()=>{current.invert=invert.checked;ctx.commit('Invertir máscara')}
  show.onchange = ()=>{ctx.showMask=show.checked;ctx.draw()}
  slider(controls,ctx,current,'feather',{reset:current.type==='radial'?60:100})
  controls.insertAdjacentHTML('beforeend','<h3>Ajustes locales</h3>')
  for (const key of ['exposure','contrast','shadows','temperature','saturation']) {
    slider(controls,ctx,current,key,{onInput(){
      if (ctx.showMask) ctx.showMask = show.checked = false
    }})
  }
}

export function buildGeometry(panel,ctx) {
  if (ctx.mode==='crop') cropPanel(panel,ctx)
  else masksPanel(panel,ctx)
}

function place(node,x,y,w,h) {
  node.style.left = 100*x+'%'
  node.style.top = 100*y+'%'
  if (w===undefined) return
  node.style.width = 100*w+'%'
  node.style.height = 100*h+'%'
}

function cropOverlay(area,ctx) {
  const {s,photo} = ctx
  const handles = ['nw','n','ne','e','se','s','sw','w']
  area.innerHTML = `<div class="crop-shade"><i></i></div><div class="crop-box" data-drag="move">
    ${handles.map(key=>`<i data-drag="${key}"></i>`).join('')}</div>`
  const box = area.lastChild
  const shade = area.firstChild.firstChild
  const size = document.getElementById('crop-size')
  const swap = document.getElementById('swap-aspect')
  drag(area,e=>{
    const handle = e.target.dataset.drag
    if (!handle) return
    const start = s.crop
    const {width,height} = area.getBoundingClientRect()
    const ratio = ctx.ratio/orientedRatio(photo,s)
    return {
      move(event) {
        const x = (event.clientX-e.clientX)/width, y = (event.clientY-e.clientY)/height
        s.crop = dragCrop(start,handle,x,y,ratio,Math.min(.1,30/width),Math.min(.1,30/height))
        ctx.draw()
      },
      end(){ctx.commit(handle==='move'?'Mover recorte':'Recortar')},
    }
  })
  return ()=>{
    const {x,y,w,h} = s.crop
    place(box,x,y,w,h)
    place(shade,x,y,w,h)
    const output = dimensions(photo.width,photo.height,s)
    if (size) size.textContent = output.width+' × '+output.height+' px'
    if (swap) swap.disabled = Math.abs(w/h*orientedRatio(photo,s)-1)<.00001
  }
}

function maskOverlay(area,ctx) {
  const {masks,crop} = ctx.s
  const m = masks[ctx.maskIndex]
  if (!m) return ()=>{}
  area.classList.add('has-mask')
  const linear = m.type==='linear'
  const handles = linear?['start','end']:['left','right','top','bottom']
  area.innerHTML = `<div class="mask-lines ${m.type}"><i></i><i></i></div>
    ${handles.map(k=>`<i class="mask-pin" data-drag="${k}"></i>`).join('')}
    ${masks.map((mask,i)=>`<i class="mask-pin center ${mask===m?'chosen':''}" data-mask="${i}" data-drag="move"></i>`).join('')}`
  const lines = area.firstChild
  const pins = area.querySelectorAll('.mask-pin')
  drag(area,e=>{
    const {mask,drag:action} = e.target.dataset
    if (mask!==undefined && Number(mask)!==ctx.maskIndex) {
      ctx.maskIndex = Number(mask)
      ctx.refresh()
      return
    }
    const rect = area.getBoundingClientRect()
    const start = {...m}
    const unitX = crop.w/rect.width, unitY = crop.h/rect.height
    const minX = 12*unitX, minY = 12*unitY
    if (!action) {
      m.x = crop.x+(e.clientX-rect.left)*unitX
      m.y = crop.y+(e.clientY-rect.top)*unitY
      ctx.draw()
    }
    return {
      move(ev) {
        const dx=(ev.clientX-e.clientX)*unitX, dy=(ev.clientY-e.clientY)*unitY
        if (action==='move') {
          m.x = clamp(start.x+dx,crop.x,crop.x+crop.w)
          m.y = clamp(start.y+dy,crop.y,crop.y+crop.h)
        } else if (linear) {
          const direction = action==='start'?-1:1
          const x = action ? start.dx+dx*direction : dx
          const y = action ? start.dy+dy*direction : dy
          if (Math.hypot(x/minX,y/minY)>1) {m.dx=x;m.dy=y}
        } else {
          if (!action || action==='left' || action==='right') {
            m.dx = Math.max(minX,action?start.dx+dx*(action==='left'?-1:1):Math.abs(dx))
          }
          if (!action || action==='top' || action==='bottom') {
            m.dy = Math.max(minY,action?start.dy+dy*(action==='top'?-1:1):Math.abs(dy))
          }
        }
        ctx.draw()
      },
      end(){ctx.commit(action==='move'?'Mover máscara':'Forma de máscara')},
    }
  })
  return ()=>{
    const x=(m.x-crop.x)/crop.w, y=(m.y-crop.y)/crop.h
    const dx=m.dx/crop.w, dy=m.dy/crop.h
    if (linear) {
      const a=dx*area.clientWidth, b=dy*area.clientHeight
      place(lines,x,y)
      lines.style.transform = 'rotate('+Math.atan2(b,a)+'rad)'
      lines.style.setProperty('--distance',Math.hypot(a,b)*m.feather/100+'px')
      place(pins[0],x-dx,y-dy)
      place(pins[1],x+dx,y+dy)
    } else {
      place(lines,x-dx,y-dy,dx*2,dy*2)
      lines.firstChild.style.inset=m.feather/2+'%'
      place(pins[0],x-dx,y)
      place(pins[1],x+dx,y)
      place(pins[2],x,y-dy)
      place(pins[3],x,y+dy)
    }
    masks.forEach((mask,i)=>place(pins[i+handles.length],(mask.x-crop.x)/crop.w,(mask.y-crop.y)/crop.h))
  }
}

export function setupGeometryOverlay(overlay,ctx) {
  const area = document.createElement('div')
  area.className = 'geo-area '+ctx.mode+'-area'
  overlay.replaceChildren(area)
  return ctx.mode==='crop' ? cropOverlay(area,ctx) : maskOverlay(area,ctx)
}
