import {frameToSensor,radiusScale,sensorToFrame} from '../lib/optics.js'
import {patchModes,patchPins,simplifyPath} from '../lib/patch.js'
import {$,clamp} from './shell.js'
import {slider,tabs} from './controls.js'
import {button} from './icons.js'

const defaults={mode:'auto',radius:6,feather:24,opacity:100,match:85}
const scale=ctx=>Math.min(ctx.photo.width,ctx.photo.height)*radiusScale
const preset=ctx=>ctx.patchBrush??={...defaults}
const sensor=(view,e,rect)=>frameToSensor(view,
  clamp((e.clientX-rect.left)/rect.width,0,1),clamp((e.clientY-rect.top)/rect.height,0,1))

export function patchPanel(area,ctx,current,update) {
  const target=current||preset(ctx)
  const active=ctx.opticTool==='patch'
  const choose=document.createElement('div')
  choose.id='patch-controls'
  area.append(choose)
  if(active) {
    choose.innerHTML='<div class="row"><div id="patch-shape"></div><label><input id="patch-pins" type="checkbox"> Pins</label></div>'
    const pins=choose.querySelector('#patch-pins')
    pins.checked=!ctx.hidePatchPins
    pins.onchange=()=>{ctx.hidePatchPins=!pins.checked;update()}
    tabs(choose.querySelector('#patch-shape'),['Freehand','Line'],+!!ctx.patchLine,i=>{
      ctx.patchLine=!!i
      if(!i)ctx.wirePreset=false
      ctx.refresh()
      $('patch-shape')?.querySelector('.active')?.focus({preventScroll:true})
    })
    choose.querySelectorAll('#patch-shape button').forEach(b=>b.setAttribute('aria-pressed',b.classList.contains('active')))
  }
  const px=2*scale(ctx)
  if(active&&target.mode==='auto'&&100*px>=2){
    const wireWidth=Math.min(8,Math.floor(100*px))
    const label='Wire preset · '+wireWidth+' px'
    choose.insertAdjacentHTML('beforeend',`<div class="row wire-options">
      <label><input id="patch-snap" type="checkbox"> Snap to wires</label>
      ${button('wire-preset',label+' · Drag between the ends to fit the curve and width','',label,'outline')}
    </div>`)
    choose.querySelector('#wire-preset').onclick=()=>{
      ctx.healIndex=-1
      ctx.patchSource=null
      ctx.patchLine=ctx.snapWire=ctx.wirePreset=true
      Object.assign(preset(ctx),defaults,{radius:wireWidth/px})
      ctx.refresh()
      $('wire-preset')?.focus({preventScroll:true})
    }
    const snap=choose.querySelector('#patch-snap')
    snap.checked=!!ctx.snapWire
    snap.onchange=()=>{
      ctx.snapWire=snap.checked
      if(!snap.checked)ctx.wirePreset=false
      ctx.refresh()
      $('patch-snap')?.focus({preventScroll:true})
    }
  }
  const modes=document.createElement('div')
  modes.id='patch-modes'
  choose.append(modes)
  tabs(modes,['Auto','Heal','Clone'],patchModes.indexOf(target.mode),i=>{
    if(target.mode===patchModes[i])return
    target.mode=preset(ctx).mode=patchModes[i]
    ctx.wirePreset=false
    ctx.patchSource=null
    if(current){
      ctx.fitWire(current)
      ctx.commit('Patch · '+['Auto','Heal','Clone'][i])
    }
    ctx.refresh()
  })
  if(active && current && target.mode!=='auto') {
    const pick=ctx.patchSource===current
    choose.insertAdjacentHTML('beforeend',button('patch-source','Pick source on the photo','target',
      pick?'Cancel source pick':'Set source',pick?'active':'outline',15))
    const source=choose.querySelector('#patch-source')
    source.setAttribute('aria-pressed',pick)
    source.onclick=()=>{ctx.patchSource=pick?null:current;ctx.refresh()}
  }
  const pixels=r=>Math.max(1,Math.round(px*r))
  const width={width:pixels(target.radius)}
  const controls=current?ctx:{draw(){},commit(){}}
  slider(choose,controls,width,'width',{name:'Width (px)',brushWidth:active,range:[1,Math.max(1,Math.floor(100*px))],
    label:'Patch · Width',reset:pixels(defaults.radius),rollback(){
      // The displayed width rounds to a whole pixel. Keep the exact radius.
      const {radius,wireSignal}=target,last=preset(ctx).radius,autoWidth=ctx.wirePreset
      return ()=>{
        target.radius=radius
        preset(ctx).radius=last
        ctx.wirePreset=autoWidth
        if(wireSignal)target.wireSignal=wireSignal
        else delete target.wireSignal
        update()
      }
    },onInput:(value,done)=>{
      ctx.wirePreset=false
      target.radius=preset(ctx).radius=Math.min(100,value/px)
      if(current&&done)ctx.fitWire(current)
      else delete target.wireSignal
      update()
    }})
  for(const [key,name] of [['feather','Feather'],['match','Match color'],['opacity','Opacity']]) {
    if(key==='match' && target.mode!=='heal')continue
    slider(choose,controls,target,key,{name,label:'Patch · '+name,reset:defaults[key],range:[0,100],
      onInput:value=>{preset(ctx)[key]=value;update()}})
  }
}

export function patchHint(ctx,current) {
  const mode=(current||preset(ctx)).mode
  if(current && ctx.patchSource===current) return 'Click clean texture to place the source.'
  if(current && mode!=='auto')return 'Drag the colored pin or Alt-click to set the source. '+(mode==='heal'?'Heal matches local color.':'Clone copies exact texture.')
  if(mode==='heal')return 'Paint over the mark, then move the colored pin to clean texture. Heal matches local color.'
  if(mode==='clone')return 'Paint where you want an exact copy, then move the colored pin to the source.'
  if(ctx.wirePreset&&ctx.patchLine&&ctx.snapWire&&scale(ctx)*100>=1)
    return 'Drag between the ends of a wire. Release to fit its curve and width. Set Width for a fixed brush.'
  if(ctx.snapWire&&scale(ctx)*100>=1)return (ctx.patchLine?'Drag a 2–16 px line. ':'Trace with a 2–16 px brush. ')+
    'Release to center the stroke on a distinct wire.'
  return ctx.patchLine?'Drag from end to end along a wire. Set the width just wider than the wire.':
    'Paint over a distraction. For wires, choose Line and drag along each straight section.'
}

// Construct the two sides and round caps in sensor space. Project both
// sides separately so perspective, rotation and crop also warp the outline.
export function patchOutline(ctx,view,path,radius,dx=0,dy=0) {
  const {width,height}=ctx.photo
  const points=[]
  const add=([x,y],angle)=>{
    const [u,v]=sensorToFrame(view,x+dx+Math.cos(angle)*radius/width,y+dy+Math.sin(angle)*radius/height)
    points.push((u*100).toFixed(5)+','+(v*100).toFixed(5))
  }
  for(const step of [1,-1]) {
    let i=step===1?0:path.length-1
    let angle=step===1?0:Math.PI
    for(;path[i+step];i+=step) {
      const a=path[i],b=path[i+step]
      const vx=b[0]-a[0],vy=b[1]-a[1]
      angle=Math.atan2(vy*height,vx*width)
      const n=view.optics?.distortion?Math.ceil(Math.hypot(vx,vy)*24):1
      for(let j=0;j<n;j++) add([a[0]+vx*j/n,a[1]+vy*j/n],angle-Math.PI*.5)
    }
    for(let j=-8;j<=8;j++)add(path[i],angle+j*Math.PI/16)
  }
  return 'M'+points.join(' ')+'Z'
}

export function patchCursor(node,ctx,view,current) {
  node.classList.add('painting')
  const cursor=node.querySelector('.patch-cursor')
  function clear(){
    ctx.patchHover=null
    cursor.removeAttribute('d')
  }
  function position(e){
    ctx.patchHover={clientX:e.clientX,clientY:e.clientY}
    const point=sensor(view,e,node.getBoundingClientRect())
    cursor.setAttribute('d',patchOutline(ctx,view,[point],(current||preset(ctx)).radius*scale(ctx)))
  }
  node.onpointermove=e=>{
    if(e.buttons||e.pointerType==='touch'||e.shiftKey)return clear()
    position(e)
  }
  node.onpointerleave=clear
  const last=ctx.patchHover
  if(last&&node.contains(document.elementFromPoint(last.clientX,last.clientY)))position(last)
}

export function paintPatch(ctx,view,e,rect,current) {
  const settings=ctx.s
  const {width,height}=ctx.photo
  const {mode,radius,feather,opacity,match}=current||preset(ctx)
  const r=radius*scale(ctx)
  const points=[sensor(view,e,rect)]
  const line=ctx.patchLine
  const start=[e.clientX,e.clientY]
  const draft=document.querySelector('#optical-overlay .patch-draft')
  let pending
  function stroke(){
    return patchPins(points,width,height,r)
  }
  function preview() {
    pending=null
    draft?.setAttribute('d',patchOutline(ctx,view,stroke().path,r))
  }
  preview()
  return {
    move(ev) {
      if(line) {
        // A straight line on a corrected photo can be curved on the sensor.
        points.length=1
        const steps=view.optics?.distortion?48:1
        for(let j=1;j<=steps;j++) points.push(sensor(view,{
          clientX:start[0]+(ev.clientX-start[0])*j/steps,
          clientY:start[1]+(ev.clientY-start[1])*j/steps,
        },rect))
      } else {
        const events=ev.getCoalescedEvents?.()
        for(const event of events?.length?events:[ev]) {
          const p=sensor(view,event,rect),last=points.at(-1)
          if(Math.hypot((p[0]-last[0])*width,(p[1]-last[1])*height)<Math.max(.1,r*.04))continue
          points.push(p)
          if(points.length>=2048)points.splice(0,points.length,...simplifyPath(points,width,height,r))
        }
      }
      if(!pending)pending=requestAnimationFrame(preview)
    },
    end(canceled) {
      cancelAnimationFrame(pending)
      if(settings!==ctx.s || ctx.opticTool!=='patch')return
      if(canceled){draft?.removeAttribute('d');return}
      const patch={...stroke(),mode,radius,feather,opacity,match,enabled:true,wireDetail:true}
      ctx.fitWire(patch,ctx.snapWire)
      ctx.healIndex=settings.heals.push(patch)-1
      ctx.commit('Add patch')
      ctx.refresh()
    },
  }
}
