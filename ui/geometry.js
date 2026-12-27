import {selectionView} from './selection-view.js'
import {combinePanel,localControls} from './mask-links.js'
import {movingSky,skyOverlay,skyPanel} from './sky.js'
import {maskTitle,setupSubject} from './subject.js'
import {brushPanel,brushOverlay,interceptSubject,rangePanel} from './brush.js'
import {dropMask} from '../lib/points.js'
import {dragCrop, fitCrop, newMask, orientedRatio, transform} from '../lib/geo.js'
import {full} from '../lib/settings.js'
import {dimensions} from '../render/geometry.js'
import {button, icon} from './icons.js'
import {slider} from './controls.js'
import {clamp, drag} from './shell.js'

const orientation = {
  left:['Rotate 90° counterclockwise','rotate'], right:['Rotate 90° clockwise','rotate'],
  flipX:['Flip horizontally','flip'], flipY:['Flip vertically','flip'],
}
const ratios = [[1,1],[5,4],[4,3],[3,2],[16,9],[2,1]]
const names = {radial:'Radial',linear:'Linear',brush:'Brush'}

function cropPanel(panel, ctx) {
  const {s,photo} = ctx
  const aspect = orientedRatio(photo,s)
  if (ctx.ratio && Math.abs(s.crop.w/s.crop.h*aspect-ctx.ratio) > .0001) ctx.ratio = 0
  const choices = [['Freeform',0],['Original',aspect]]
  for (const [w,h] of ratios) {
    choices.push([w+' : '+h,w/h])
    if (w!==h) choices.push([h+' : '+w,h/w])
  }
  if (ctx.ratio && !choices.some(([,v])=>Math.abs(v-ctx.ratio)<.00001)) {
    choices.push([Math.abs(aspect*ctx.ratio-1)<.00001?'Original (swapped)':'Custom',ctx.ratio])
  }
  panel.innerHTML = `<div class="content geo-panel">
    <div class="row"><label for="crop-aspect">Aspect ratio</label><span id="crop-size"></span></div>
    <div class="row crop-choice">
      <div><select id="crop-aspect">${choices.map(([k,v])=>`<option value="${v}">${k}</option>`).join('')}</select>${icon('down',15)}</div>
      ${button('swap-aspect','Swap width and height','rotate','','outline')}
    </div>
    <h3>Orientation</h3>
    <div class="row geo-tools">${Object.entries(orientation).map(([k,[label,glyph]])=>
      button('geo-'+k,label,glyph,'','outline',20)).join('')}</div>
    <div id="crop-angle"></div>
    <p class="hint">Drag an edge or a corner to resize the crop. Drag inside the frame to reposition it.</p>
    ${button('crop-reset','Reset crop','reset','Reset crop','outline',16)}
  </div>`
  const select = panel.querySelector('#crop-aspect')
  select.selectedIndex = choices.findIndex(([,v])=>Math.abs(v-ctx.ratio)<.00001)
  function apply(ratio) {
    ctx.ratio = ratio
    s.crop = fitCrop(s.crop,ratio/aspect)
    ctx.commit('Change aspect ratio')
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
    ctx.commit('Reset crop')
    ctx.refresh()
  }
}

function masksPanel(panel,ctx) {
  const {masks,crop} = ctx.s
  ctx.maskIndex = clamp(ctx.maskIndex ?? 0,0,Math.max(0,masks.length-1))
  const current = masks[ctx.maskIndex]
  panel.innerHTML = `<div class="content geo-panel">
    <div class="row"><span>Create mask</span><span class="geo-count">${masks.length} / 6</span></div>
    <div class="row geo-tools create-mask">${Object.entries(names).map(([id,name])=>
      button('new-'+id,'Create '+name.toLowerCase()+' mask',id,name,'outline',20)).join('')}</div>
    <div id="auto-masks"></div><div id="mask-list"></div>
    <p class="hint">${!current ? 'Choose a mask to adjust light and color in part of the photo.'
      : movingSky(ctx)?'Drag on the photo to position the sky. Choose Refine mask to touch up the edge.'
      : current.type==='brush'?'Paint directly on the photo to refine the selection.'
      : current.type==='radial' ? 'Drag the center or edges of the oval. Drag elsewhere on the photo to redraw it.'
      : 'Drag the center to move the gradient. Drag either end to rotate or resize it.'}</p>
    <div id="mask-controls"></div>
  </div>`
  setupSubject(panel.querySelector('#auto-masks'),ctx)
  const save = label=>{ctx.commit(label);ctx.refresh()}
  for (const type in names) {
    const create = panel.querySelector('#new-'+type)
    create.disabled = masks.length>=6
    create.onclick = ()=>{
      ctx.maskIndex = masks.push(newMask(type,crop))-1
      ctx.showMask=type==='brush'
      if(ctx.brush)ctx.brush.mode='add'
      save('Create '+names[type].toLowerCase()+' mask')
    }
  }
  const list = panel.querySelector('#mask-list')
  masks.forEach((m,i)=>{
    const row = document.createElement('div')
    row.className = 'row mask-row'+(i===ctx.maskIndex?' chosen':'')
    row.innerHTML = `<button>${icon(m.type,17)} ${maskTitle(m,names[m.type])} ${i+1}</button>
      ${button('eye-'+i,(m.enabled?'Hide':'Show')+' mask '+(i+1),m.enabled?'eye':'hide','', '',16)}
      ${button('dup-'+i,'Duplicate mask '+(i+1),'copy','','',15)}
      ${button('del-'+i,'Delete mask '+(i+1),'trash','','',16)}`
    const [choose,eye,duplicate,remove] = row.children
    if(m.links?.length){
      const sources=document.createElement('span')
      sources.className='source-list'
      sources.textContent=m.links.map(l=>({add:'+',subtract:'−',intersect:'∩'}[l.op])+(l.index+1)).join(' ')
      choose.append(sources)
    }
    choose.onclick = ()=>{ctx.maskIndex=i;ctx.refresh()}
    eye.onclick = ()=>{m.enabled=!m.enabled;save(m.enabled?'Show mask':'Hide mask')}
    duplicate.disabled=masks.length===6
    duplicate.onclick=()=>{
      ctx.maskIndex=masks.push(structuredClone(m))-1
      save('Duplicate mask')
    }
    remove.onclick = ()=>{
      const hidden=dropMask(ctx.s,i)
      if(hidden)ctx.notify('Linked adjustments hidden. Review the masks before showing them.',5000)
      if (ctx.maskIndex>i) ctx.maskIndex--
      if (!masks.length) ctx.showMask = false
      save('Delete mask')
    }
    list.append(row)
  })
  if (!current) return
  const controls = panel.querySelector('#mask-controls')
  controls.innerHTML = `<div class="row mask-options">
    <label><input type="checkbox" ${current.invert?'checked':''}>Invert</label>
    <label><input id="show-mask" type="checkbox" ${current.enabled?(ctx.showMask?'checked':''):'disabled'}>Show overlay</label>
  </div>`
  const [invert,show] = controls.querySelectorAll('input')
  invert.onchange = ()=>{current.invert=invert.checked;ctx.commit('Invert mask')}
  selectionView(ctx,show)
  show.onchange = ()=>{ctx.showMask=show.checked;ctx.draw()}
  if(current.type==='brush'){
    skyPanel(controls,ctx,current)
    if(!movingSky(ctx))brushPanel(controls,ctx)
  }
  else slider(controls,ctx,current,'feather',{reset:current.type==='radial'?60:100})
  combinePanel(controls,ctx,names)
  rangePanel(controls,ctx,current)
  localControls(controls,ctx,current,show)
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
      end(cancelled){
        if(cancelled){s.crop=start;ctx.draw()}
        else ctx.commit(handle==='move'?'Move crop':'Crop')
      },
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
  interceptSubject(area,ctx)
  if (!m) return ()=>{}
  if (movingSky(ctx))return skyOverlay(area,ctx)
  if (m.type==='brush')return brushOverlay(area,ctx,m)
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
      end(cancelled){
        if(cancelled){Object.assign(m,start);ctx.draw()}
        else ctx.commit(action==='move'?'Move mask':'Reshape mask')
      },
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
    masks.forEach((mask,i)=>{
      const pin=pins[i+handles.length]
      pin.hidden=mask.type==='brush'
      place(pin,(mask.x-crop.x)/crop.w,(mask.y-crop.y)/crop.h)
    })
  }
}

export function setupGeometryOverlay(overlay,ctx) {
  const area = document.createElement('div')
  area.className = 'geo-area '+ctx.mode+'-area'
  overlay.replaceChildren(area)
  return ctx.mode==='crop' ? cropOverlay(area,ctx) : maskOverlay(area,ctx)
}
