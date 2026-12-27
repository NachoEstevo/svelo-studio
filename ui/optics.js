import {geometry} from '../render/geometry.js'
import {frameToSensor,guide,radiusScale,sensorToFrame} from '../lib/optics.js'
import {$,clamp} from './shell.js'
import {button} from './icons.js'
import {slider} from './controls.js'

const limit = 16
const dimensions = ctx => geometry(ctx.photo.width,ctx.photo.height,ctx.s)
const maxRadius = ctx => Math.min(ctx.photo.width,ctx.photo.height) * radiusScale
const across = (e,rect) => [clamp((e.clientX-rect.left)/rect.width,0,1),clamp((e.clientY-rect.top)/rect.height,0,1)]
const active = (ctx,tool) => ctx.opticTool===tool

function selectTool(ctx,tool) {
  ctx.opticTool=active(ctx,tool)?null:tool
  ctx.inspecting=ctx.compare=false
  ctx.pick(false)
  ctx.refresh()
}

export function opticsPanel(body,ctx) {
  const {optics,heals}=ctx.s
  const index=ctx.healIndex=clamp(ctx.healIndex??0,0,Math.max(0,heals.length-1))
  const current=heals[index]
  const area=document.createElement('div')
  area.id='optics-panel'
  body.append(area)
  area.innerHTML=`
    <div class="optic-tools">
      ${button('guide-vertical','Draw a vertical guide','linear','Vertical','outline',16)}
      ${button('guide-horizontal','Draw a horizontal guide','linear','Horizontal','outline',16)}
    </div>
    <p class="hint">${ctx.opticTool&&!active(ctx,'heal')?'Trace a '+ctx.opticTool+' edge near the side of the frame.':'Trace a straight edge with a guide, or adjust perspective below.'}</p>
    <div class="lens-controls"></div>
    <div class="repair-title row">
      <strong>Spot repair</strong>
      ${button('repair-tool','Toggle spot repair',active(ctx,'heal')?'check':'plus',active(ctx,'heal')?'Done':'Repair',active(ctx,'heal')?'primary':'outline',15)}
    </div>
    <p class="hint">${active(ctx,'heal')?'Click a blemish, or drag from it to choose the source. Move either pin to refine.':'Copy nearby texture onto a small area and match the surrounding light.'}</p>
    <div class="repair-controls"></div>`
  for(const tool of ['vertical','horizontal','heal']) {
    const b=area.querySelector(tool==='heal'?'#repair-tool':'#guide-'+tool)
    b.onclick=()=>selectTool(ctx,tool)
    b.setAttribute('aria-pressed',active(ctx,tool))
  }
  const lens=area.querySelector('.lens-controls')
  for(const [key,name] of [['vertical','Vertical'],['horizontal','Horizontal'],['distortion','Distortion'],['redCA','Red fringe'],['blueCA','Blue fringe']]) {
    slider(lens,ctx,optics,key,{name,onInput:()=>showOptics(ctx)})
  }
  if(!current) return
  const controls=area.querySelector('.repair-controls')
  controls.innerHTML=`<div class="row">
    <select id="repair-select" aria-label="Repair selection">${heals.map((_,i)=>'<option value="'+i+'">Spot '+(i+1)+' of '+heals.length+'</option>').join('')}</select>
    ${button('repair-eye',current.enabled?'Hide repair':'Show repair',current.enabled?'eye':'hide','','',17)}
    ${button('repair-delete','Delete repair','trash','','',16)}
    </div>`
  const menu=controls.querySelector('select')
  menu.value=index
  menu.onchange=()=>{ctx.healIndex=+menu.value;ctx.opticTool='heal';ctx.refresh()}
  controls.querySelector('#repair-eye').onclick=()=>{
    current.enabled=!current.enabled
    ctx.commit(current.enabled?'Show repair':'Hide repair')
    ctx.refresh()
  }
  controls.querySelector('#repair-delete').onclick=()=>{
    heals.splice(index,1)
    ctx.commit('Delete repair')
    ctx.refresh()
  }
  for(const [key,name,reset] of [['radius','Size',18],['feather','Feather',40],['match','Match light',75],['opacity','Opacity',100]]) {
    slider(controls,ctx,current,key,{name,label:'Repair · '+name,reset,range:[key==='radius'?1:0,100],onInput:()=>showOptics(ctx)})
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
  if(!ctx.opticTool || ctx.mode!=='edit' || ctx.compare) return
  const node=document.createElement('div')
  node.id='optical-overlay'
  const view=dimensions(ctx)
  let paths='',dots=''
  if(trace) paths=line(...trace)
  if(active(ctx,'heal')) {
    for(const [i,s] of ctx.s.heals.entries()) {
      const target=sensorToFrame(view,s.x,s.y)
      if(ctx.healIndex!==i) {dots+=dot(target,'other');continue}
      const source=sensorToFrame(view,s.sx,s.sy)
      paths+=line(target,source)
      paths+='<polygon points="'+ring(ctx,view,s.x,s.y,s.radius*maxRadius(ctx))+'"/>'
      paths+='<polygon class="source" points="'+ring(ctx,view,s.sx,s.sy,s.radius*maxRadius(ctx))+'"/>'
      dots+=dot(target,'target')+dot(source,'source')
    }
  }
  node.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none">'+paths+'</svg>'+dots
  $('overlay').append(node)
}

function guidedDrag(ctx,type,start,rect) {
  let current=start
  return {
    move(e) {current=across(e,rect);showOptics(ctx,[start,current])},
    end() {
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
    for(const source of [false,true]) {
      if(source && index!==ctx.healIndex) continue
      const [x,y]=sensorToFrame(view,source?s.sx:s.x,source?s.sy:s.y)
      const distance=Math.hypot((start[0]-x)*rect.width,(start[1]-y)*rect.height)
      if(distance<closest){closest=distance;selected={index,source}}
    }
  }
  return selected
}

export function opticalDrag(ctx,e,rect) {
  if(ctx.compare) return
  const start=across(e,rect)
  if(!active(ctx,'heal')) return guidedDrag(ctx,ctx.opticTool,start,rect)
  const view=dimensions(ctx)
  const list=ctx.s.heals
  const hit=nearest(ctx,view,rect,start)
  if(hit) ctx.healIndex=hit.index
  else {
    if(list.length===limit) {ctx.notify('Up to 16 repairs per photo.');return}
    const [x,y]=frameToSensor(view,...start)
    const {radius=18,feather=40,opacity=100,match=75}=list[ctx.healIndex]||{}
    const offset=radius*maxRadius(ctx)*2.6/ctx.photo.width
    const sx=x+(x>.5?-offset:offset)
    ctx.healIndex=list.push({x,y,sx,sy:y,radius,feather,opacity,match,enabled:true})-1
  }
  const repair=list[ctx.healIndex]
  showOptics(ctx)
  ctx.draw()
  return {
    move(ev) {
      if(!hit && Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<4) return
      const [x,y]=frameToSensor(view,...across(ev,rect))
      if(!hit||hit.source) Object.assign(repair,{sx:x,sy:y})
      else Object.assign(repair,{x,y})
      showOptics(ctx)
      ctx.draw()
    },
    end() {ctx.commit(hit?'Move repair':'Add repair');ctx.refresh()},
  }
}
