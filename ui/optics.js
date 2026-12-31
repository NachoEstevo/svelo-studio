import {geometry} from '../render/geometry.js'
import {frameToSensor,guide,radiusScale,sensorToFrame} from '../lib/optics.js'
import {$,clamp} from './shell.js'
import {button} from './icons.js'
import {slider} from './controls.js'
import {wireFinder} from './wire-review.js'
import {movePatch} from '../lib/patch.js'
import {paintPatch,patchCursor,patchHint,patchOutline,patchPanel} from './patch.js'

const limit = 16
const dimensions = ctx => geometry(ctx.photo.width,ctx.photo.height,ctx.s)
const maxRadius = ctx => Math.min(ctx.photo.width,ctx.photo.height) * radiusScale
const across = (e,rect) => [clamp((e.clientX-rect.left)/rect.width,0,1),clamp((e.clientY-rect.top)/rect.height,0,1)]
const active = (ctx,tool) => ctx.opticTool===tool
const currentPatch=ctx=>ctx.s.heals[ctx.healIndex]?.path?ctx.s.heals[ctx.healIndex]:null

function selectTool(ctx,tool) {
  const direct=ctx.mode==='retouch'
  if(direct&&active(ctx,tool))return
  ctx.opticTool=active(ctx,tool)?null:tool
  ctx.patchSource=null
  ctx.inspecting=ctx.compare=false
  ctx.pick(false)
  ctx.refresh(direct)
  if(direct)return
  if(ctx.opticTool==='patch'||ctx.opticTool==='heal') {
    const panel=$('panel')
    const top=$('optics-panel').getBoundingClientRect().top-panel.getBoundingClientRect().top
    if(top>20)panel.scrollTop+=top-12
  }
}

export function opticsPanel(body,ctx) {
  const direct=ctx.mode==='retouch'
  const {heals}=ctx.s
  const patch=active(ctx,'patch'),spot=active(ctx,'heal')
  let index=clamp(ctx.healIndex??0,0,heals.length-1)
  if(patch && ctx.healIndex===-1)index=-1
  else if(patch||spot) {
    if(!!heals[index]?.path!==patch)index=heals.findLastIndex(h=>!!h.path===patch)
  }
  if(index>=0)ctx.healIndex=index
  const current=heals[index]
  const hint=patch?patchHint(ctx,current):spot?
    'Tap a blemish or drag from it to clean texture. Move either pin to refine.':
    'Use Spot for dust or Patch to paint over wires and small distractions.'
  const resizable=patch?(!current||ctx.patchSource!==current):spot&&current
  const resizeHint=!direct&&resizable?' Alt/Option + scroll to resize.':''
  const area=document.createElement('div')
  area.id='optics-panel'
  body.append(area)
  area.innerHTML=`
    <div class="retouch">
    ${direct?`<div class="tabs">
      ${button('patch-tool','Patch','brush','Patch',patch?'active':'',15)}
      ${button('repair-tool','Spot repair','target','Spot',spot?'active':'',15)}
    </div>`:`<div class="repair-title row">
      <strong>${patch?'Patch':spot?'Spot repair':'Retouch'}</strong><span class="flex"></span>
      ${button('repair-tool','Toggle spot repair',spot?'check':'target',spot?'Done':'Spot',spot?'primary':'outline',15)}
      ${button('patch-tool','Toggle patch tool',patch?'check':'brush',patch?'Done':'Patch',patch?'primary':'outline',15)}
    </div>`}
    ${direct?button('remove-in-compose','Remove in Compose','layers','Remove in Compose','outline',15):''}
    <p class="hint">${hint}${resizeHint}</p>
    <div class="repair-controls"></div>
    ${direct&&resizable?'<p class="hint repair-keys">Resize with [ ] or Alt/Option + scroll. Hold Space and drag to pan when zoomed.</p>':''}
    </div>`
  for(const [tool,id] of [['patch','patch-tool'],['heal','repair-tool']]){
    const b=$(id)
    b.onclick=()=>selectTool(ctx,tool)
    b.setAttribute('aria-pressed',active(ctx,tool))
  }
  if(direct){
    const remove=$('remove-in-compose')
    remove.disabled=$('compose-open').disabled
    remove.onclick=()=>ctx.compose('remove-open')
  }
  if(!direct)lensPanel(area,ctx,ctx.opticTool&&!spot&&!patch)
  const controls=area.querySelector('.repair-controls')
  function mountPatchControls(){
    const help=area.querySelector('.retouch > .hint')
    const sync=()=>{
      controls.querySelector('#wire-preset')?.setAttribute('aria-pressed',!!ctx.wirePreset)
      const text=patchHint(ctx,current)+resizeHint
      if(help.textContent!==text)help.textContent=text
    }
    patchPanel(controls,ctx,current,()=>{sync();showOptics(ctx)})
    sync()
  }
  if(patch)wireFinder(area.querySelector('.retouch'),ctx,dimensions(ctx),limit,()=>showOptics(ctx))
  if(!current&&(!patch||!heals.length))return patch&&mountPatchControls()
  controls.innerHTML=`<div class="row">
    <select id="repair-select" aria-label="Repair selection">${patch?'<option value="-1">New patch</option>':''}${heals.map((s,i)=>'<option value="'+i+'">'+(s.path?'Patch ':'Spot ')+(i+1)+' of '+heals.length+'</option>').join('')}</select>
    ${current?button('repair-eye',current.enabled?'Hide repair':'Show repair',current.enabled?'eye':'hide','','',17)+
      button('repair-delete','Delete repair','trash','','',16):''}
    </div>`
  const menu=controls.querySelector('select')
  menu.value=index
  menu.onchange=()=>{
    ctx.healIndex=+menu.value
    ctx.opticTool=ctx.healIndex<0||heals[ctx.healIndex].path?'patch':'heal'
    ctx.patchSource=null
    ctx.refresh()
  }
  if(!current)return mountPatchControls()
  controls.querySelector('#repair-eye').onclick=()=>{
    current.enabled=!current.enabled
    ctx.commit(current.enabled?'Show repair':'Hide repair')
    ctx.refresh()
  }
  controls.querySelector('#repair-delete').onclick=()=>{
    heals.splice(index,1)
    ctx.patchSource=null
    ctx.commit('Delete repair')
    ctx.refresh()
  }
  if(current.path)return patch&&mountPatchControls()
  for(const [key,name,reset] of [['radius','Size',18],['feather','Feather',40],['match','Match light',75],['opacity','Opacity',100]]) {
    slider(controls,ctx,current,key,{name,label:'Repair · '+name,wheelWidth:spot&&key==='radius',reset,range:[key==='radius'?1:0,100],onInput:()=>showOptics(ctx)})
  }
}

function lensPanel(area,ctx,guiding) {
  area.insertAdjacentHTML('beforeend',`
    <div class="optic-tools">
      ${button('guide-vertical','Draw a vertical guide','linear','Vertical','outline',16)}
      ${button('guide-horizontal','Draw a horizontal guide','linear','Horizontal','outline',16)}
    </div>
    <p class="hint">${guiding?'Trace a '+ctx.opticTool+' edge near the side of the frame.':'Trace a straight edge with a guide, or adjust perspective below.'}</p>
    <div class="lens-controls"></div>`)
  for(const tool of ['vertical','horizontal']){
    const b=$('guide-'+tool)
    b.onclick=()=>selectTool(ctx,tool)
    b.setAttribute('aria-pressed',active(ctx,tool))
  }
  const lens=area.querySelector('.lens-controls')
  for(const [key,name] of [['vertical','Vertical'],['horizontal','Horizontal'],['distortion','Distortion'],['redCA','Red fringe'],['blueCA','Blue fringe']]) {
    slider(lens,ctx,ctx.s.optics,key,{name,onInput:()=>showOptics(ctx)})
  }
}

function ring(ctx,view,x,y,radius) {
  const points=[]
  for(let i=0;i<40;i++) {
    const angle=i*Math.PI/20
    const dx=Math.cos(angle)*radius/ctx.photo.width
    const dy=Math.sin(angle)*radius/ctx.photo.height
    const [u,v]=sensorToFrame(view,x+dx,y+dy)
    points.push((100*u)+','+(100*v))
  }
  return points.join(' ')
}

const dot = ([x,y],type) => `<i class="pin-${type}" style="left:${100*x}%;top:${100*y}%"></i>`
const line = ([x,y],[a,b]) => `<line x1="${100*x}" y1="${100*y}" x2="${100*a}" y2="${100*b}"/>`

export function showOptics(ctx,trace) {
  $('optical-overlay')?.remove()
  if(ctx.compare&&ctx.wireReview)ctx.cancelSelection()
  if(!ctx.opticTool || ctx.compare || ctx.wirePreview) return
  const node=document.createElement('div')
  node.id='optical-overlay'
  const view=dimensions(ctx)
  let paths='',dots=''
  if(trace) paths=line(...trace)
  const patch=active(ctx,'patch')
  if(patch&&ctx.wireReview){
    for(const {mark,number,u,v,checked} of ctx.wireReview){
      if(checked)paths+='<path class="wire-candidate" d="'+patchOutline(ctx,view,mark.path,mark.radius*maxRadius(ctx))+'"/>'
      dots+=`<label for="wire-choice-${number}" class="wire-number${checked?'':' wire-off'}" style="--x:${u*100}%;--y:${v*100}%">${number}</label>`
    }
  }else if(active(ctx,'heal') || (patch&&!ctx.hidePatchPins)) {
    for(const [i,s] of ctx.s.heals.entries()) {
      if(patch!==!!s.path) continue
      const target=sensorToFrame(view,s.x,s.y)
      if(ctx.healIndex!==i) {dots+=dot(target,'other');continue}
      const source=sensorToFrame(view,s.sx,s.sy)
      const r=s.radius*maxRadius(ctx)
      if(s.path) {
        paths+='<path class="patch-edge" d="'+patchOutline(ctx,view,s.path,r)+'"/>'
        dots+=dot(target,'target')
        if(s.mode!=='auto') {
          paths+=line(target,source)+'<path class="source" d="'+patchOutline(ctx,view,s.path,r,s.sx-s.x,s.sy-s.y)+'"/>'
          dots+=dot(source,'source')
        }
        continue
      }
      paths+=line(target,source)
      paths+='<polygon points="'+ring(ctx,view,s.x,s.y,r)+'"/>'
      paths+='<polygon class="source" points="'+ring(ctx,view,s.sx,s.sy,r)+'"/>'
      dots+=dot(target,'target')+dot(source,'source')
    }
  }
  if(patch&&!ctx.wireReview)paths+='<path class="patch-cursor"/><path class="patch-draft"/>'
  node.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none">'+paths+'</svg>'+dots
  $('overlay').append(node)
  if(patch&&!ctx.wireReview)patchCursor(node,ctx,view,currentPatch(ctx))
}

function guidedDrag(ctx,type,start,rect) {
  let current=start
  return {
    move(e) {current=across(e,rect);showOptics(ctx,[start,current])},
    end(cancelled) {
      if(cancelled)return showOptics(ctx)
      const value=guide(dimensions(ctx),type,start,current)
      if(value===null) {ctx.notify('Trace a longer line away from the image center.');showOptics(ctx);return}
      ctx.s.optics[type]=clamp(Math.round(value),-100,100)
      if(Math.abs(value)>100) ctx.notify('Correction reached its limit. Straighten the photo first.')
      ctx.opticTool=null
      ctx.commit('Guide · '+type)
      ctx.refresh()
    },
  }
}

function nearest(ctx,view,rect,start) {
  let closest=14,selected
  for(const [index,s] of ctx.s.heals.entries()) {
    if(active(ctx,'patch')!==!!s.path)continue
    for(const source of [false,true]) {
      if(source && (index!==ctx.healIndex || s.mode==='auto')) continue
      const [x,y]=sensorToFrame(view,source?s.sx:s.x,source?s.sy:s.y)
      const distance=Math.hypot((start[0]-x)*rect.width,(start[1]-y)*rect.height)
      if(distance<closest){closest=distance;selected={index,source}}
    }
  }
  return selected
}

export function opticalDrag(ctx,e,rect) {
  if(ctx.compare||ctx.wireReview) return
  const start=across(e,rect)
  const patch=active(ctx,'patch')
  if(!active(ctx,'heal')&&!patch) return guidedDrag(ctx,ctx.opticTool,start,rect)
  const view=dimensions(ctx)
  const list=ctx.s.heals
  const current=patch&&currentPatch(ctx)
  const [x0,y0]=frameToSensor(view,...start)
  if(current && (e.altKey || ctx.patchSource===current)) {
    if(current.mode==='auto')current.mode='heal'
    delete current.wireSignal
    Object.assign(current,{sx:x0,sy:y0})
    ctx.patchSource=null
    ctx.commit('Patch · Source')
    ctx.refresh()
    return
  }
  const hit=!(patch&&ctx.hidePatchPins)&&nearest(ctx,view,rect,start)
  const previous=ctx.healIndex
  if(hit) ctx.healIndex=hit.index
  else {
    if(list.length===limit) {ctx.notify('Up to 16 repairs per photo.');return}
    if(patch)return paintPatch(ctx,view,e,rect,current)
    const x=x0,y=y0
    const prior=list[ctx.healIndex]
    const {radius=18,feather=40,opacity=100,match=75}=prior?.path?{}:prior||{}
    const offset=radius*maxRadius(ctx)*2.6/ctx.photo.width
    const sx=x+(x>.5?-offset:offset)
    ctx.healIndex=list.push({x,y,sx,sy:y,radius,feather,opacity,match,enabled:true})-1
  }
  const repair=list[ctx.healIndex]
  const before={...repair}
  showOptics(ctx)
  ctx.draw()
  return {
    move(ev) {
      if(list!==ctx.s.heals || !ctx.opticTool)return
      if(!hit && Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<4) return
      const [x,y]=frameToSensor(view,...across(ev,rect))
      if(patch && !hit.source){
        delete repair.wireSignal
        Object.assign(repair,movePatch(before,before.x+x-x0,before.y+y-y0))
      }
      else if(!hit||hit.source) Object.assign(repair,{sx:x,sy:y})
      else Object.assign(repair,{x,y})
      showOptics(ctx)
      ctx.draw()
    },
    end(cancelled) {
      if(list!==ctx.s.heals)return
      if(cancelled){
        if(hit)Object.assign(repair,before)
        else list.pop()
        ctx.healIndex=previous
        showOptics(ctx)
        ctx.draw()
        return
      }
      if(patch&&!hit.source){
        if(repair.x===before.x&&repair.y===before.y)Object.assign(repair,before)
        else ctx.fitWire(repair)
      }
      ctx.commit(patch?'Move patch':hit?'Move repair':'Add repair')
      ctx.refresh()
    },
  }
}
