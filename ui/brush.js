import {clamp,drag,dragActive,$} from './shell.js'
import {slider,tabs} from './controls.js'
import {button} from './icons.js'
import {newMask,orientedRatio} from '../lib/geo.js'
import {frameToSensor} from '../lib/optics.js'
import {maskView,tipMatrix} from '../render/mask-space.js'
import {prepareMasks} from '../render/brush.js'

export async function addBitmapMask(ctx,bitmap,label,point,signal){
  const {s}=ctx
  const mask={...newMask('brush',s.crop),label,bitmap}
  await prepareMasks({masks:[mask]})
  if(signal?.aborted||ctx.s!==s||s.masks.length>=6||ctx.mode!==(point?'point':'masks'))return
  if(point&&point!==s.points[ctx.pointIndex])return
  ctx.maskIndex=s.masks.push(mask)-1
  if(point){
    point.mask=ctx.maskIndex
    ctx.sampling=null
    ctx.showRange=true
  }else ctx.showMask=true
  ctx.commit((point?'Limit color to ':'Select ')+label.toLowerCase())
  ctx.refresh()
}

// Some layouts need Alt or AltGr to type the brackets.
export function resizeBrush(ctx,event) {
  if((event.ctrlKey||event.metaKey)&&!event.getModifierState('AltGraph'))return
  const width=document.querySelector('[data-brush-width]')
  if(!width||ctx.subjectPick||ctx.compare||dragActive())return
  event.preventDefault()
  width.dispatchEvent(new CustomEvent('resize-brush',{detail:event.key===']'?1:-1}))
}

function sizeTip(tip,ctx,rect) {
  const {crop}=ctx.s
  const w=rect.width/crop.w,h=rect.height/crop.h
  // The rasterizer keeps at least a one-pixel radius on its 1536 grid.
  tip.style.width=Math.max(Math.max(w,h)/768,Math.min(w,h)*ctx.brush.size/100)+'px'
}

export function brushPanel(parent,ctx){
  const brush=ctx.brush??={size:12,feather:60,flow:100,mode:'add'}
  const ops=['add','erase','intersect']
  tabs(parent,['Paint','Erase','Intersect'],ops.indexOf(brush.mode),i=>{brush.mode=ops[i]})
  const controls={draw(){},commit(){}}
  slider(parent,controls,brush,'size',{name:'Size (%)',range:[.2,100,.1],brushWidth:true,reset:12,
    onInput(){
      const tip=$('brush-tip')
      if(tip&&!tip.hidden)sizeTip(tip,ctx,tip.parentElement.getBoundingClientRect())
    }})
  slider(parent,controls,brush,'feather',{range:[0,100],reset:60})
  slider(parent,controls,brush,'flow',{name:'Flow',range:[1,100],reset:100})
  parent.insertAdjacentHTML('beforeend','<p class="hint">Alt/Option + scroll or [ and ] to resize. Alt-drag to erase. Pen pressure changes width and flow.</p>')
}

export function rangePanel(parent,ctx,m) {
  const d=document.createElement('details')
  d.className='mask-range'
  d.innerHTML='<summary>Limit by light & color</summary>'
  d.open=!!m.range
  parent.append(d)
  d.insertAdjacentHTML('beforeend',`<div class="row range-picks">
    ${button('pick-range-hue','Sample the original hue','picker','Pick hue','outline',15)}
    ${button('pick-range-light','Sample the original lightness','picker','Pick light','outline',15)}
  </div><p class="hint" role="status" hidden>Click a patch on the photo. Esc to cancel.</p>`)
  const base={low:0,high:100,hue:30,width:180,softness:50}
  const values={...base,...m.range}
  const update=()=>{
    if(values.low===0&&values.high===100&&values.width===180)delete m.range
    else m.range={...values}
  }
  const sync={}
  for(const key of ['hue','light']){
    const pick=$('pick-range-'+key)
    const hint=d.querySelector('[role=status]')
    function cancel(){
      pick.classList.remove('active')
      $('surface').classList.remove('range-pick')
      hint.hidden=true
      if(ctx.subjectPick?.select===sample)ctx.subjectPick=null
      if(ctx.cancelSelection===cancel)ctx.cancelSelection=null
    }
    function sample(point){
      const color=ctx.maskColor(point)
      if(!color)return ctx.notify('Choose an opaque spot inside the picture.')
      const [l,c,h]=color
      if(key==='hue'){
        if(c<.012)return ctx.notify('Very little color here. Try Pick light instead.')
        values.hue=Math.round(h*180/Math.PI+360)%360
        if(values.width===180)values.width=30
      }else{
        values.low=clamp(Math.round(l*100)-12,0,100)
        values.high=clamp(Math.round(l*100)+12,0,100)
      }
      cancel()
      update()
      Object.values(sync).forEach(fn=>fn())
      ctx.showMask=$('show-mask').checked=m.enabled
      ctx.commit(key==='hue'?'Sample mask hue':'Sample mask lightness')
    }
    pick.onclick=()=>{
      const stop=ctx.cancelSelection===cancel
      ctx.cancelSelection?.()
      if(stop)return
      pick.classList.add('active')
      $('surface').classList.add('range-pick')
      hint.hidden=false
      ctx.subjectPick={select:sample}
      ctx.cancelSelection=cancel
    }
  }
  for(const [key,label,max] of [['low','Dark limit',100],['high','Bright limit',100],['hue','Hue center',360],['width','Hue width',180],['softness','Softness',100]]){
    sync[key]=slider(d,ctx,values,key,{name:label,range:[key==='width'?1:0,max],reset:base[key],label:'Mask · '+label,
      rollback(){
        const before={...values}
        return ()=>{
          Object.assign(values,before)
          update()
          Object.values(sync).forEach(fn=>fn())
        }
      },
      onInput(){
        if(key==='low'&&values.high<values.low){values.high=values.low;sync.high()}
        if(key==='high'&&values.high<values.low){values.low=values.high;sync.low()}
        if(key==='hue'&&values.width===180){values.width=35;sync.width()}
        update()
      }})
  }
  const reset=document.createElement('button')
  reset.className='outline'
  reset.textContent='Clear range'
  reset.onclick=()=>{delete m.range;ctx.commit('Clear mask range');ctx.refresh()}
  d.append(reset)
}

export function brushOverlay(area,ctx,m){
  const {crop}=ctx.s
  const brush=ctx.brush
  const view=m.anchor==='photo'&&maskView(orientedRatio(ctx.photo,ctx.s),ctx.s)
  area.classList.add('brush-area')
  area.innerHTML='<i id="brush-tip" hidden></i>'
  const tip=area.firstChild
  function position(e) {
    const rect=area.getBoundingClientRect()
    tip.hidden=false
    tip.style.left=(e.clientX-rect.left)+'px'
    tip.style.top=(e.clientY-rect.top)+'px'
    sizeTip(tip,ctx,rect)
    if(view)tip.style.transform='translate(-50%,-50%) matrix('+tipMatrix(view,...location(e,rect))+',0,0)'
  }
  function location(e,rect){
    return [crop.x+crop.w*clamp((e.clientX-rect.left)/rect.width,0,1),
            crop.y+crop.h*clamp((e.clientY-rect.top)/rect.height,0,1)]
  }
  function sample(e,rect){
    const point=location(e,rect)
    const [x,y]=view?frameToSensor(view,...point):point
    return [x,y,e.pointerType==='pen'?clamp(e.pressure,.08,1):1]
  }
  area.addEventListener('pointermove',position)
  area.onpointerleave=()=>{tip.hidden=true}
  drag(area,e=>{
    if(!m.enabled){ctx.notify('Show the mask before painting.');return}
    const mode=e.altKey?'erase':brush.mode
    if(mode!=='add'&&!m.strokes.length&&!m.bitmap){ctx.notify('Paint a selection first.');return}
    position(e)
    const stroke={...brush,mode,points:[sample(e,area.getBoundingClientRect())]}
    const settings=ctx.s,overlay=ctx.showMask
    m.strokes.push(stroke)
    ctx.showMask=true
    const show=$('show-mask')
    if(show)show.checked=true
    ctx.draw()
    return {
      move(ev){
        const samples=ev.getCoalescedEvents?.()
        const count=stroke.points.length
        const rect=area.getBoundingClientRect()
        for(const event of samples?.length?samples:[ev]){
          const pt=sample(event,rect)
          const prev=stroke.points.at(-1)
          if(Math.hypot(prev[0]-pt[0],prev[1]-pt[1])<Math.min(.0006,stroke.size*.001))continue
          stroke.points.push(pt)
        }
        if(count!==stroke.points.length)ctx.draw()
      },
      end(canceled){
        if(ctx.s!==settings||stroke!==m.strokes.at(-1))return
        if(canceled){
          m.strokes.pop()
          ctx.showMask=overlay
          if(show)show.checked=overlay
          tip.hidden=true
          ctx.draw()
        }else ctx.commit(mode==='erase'?'Erase stroke':mode==='intersect'?'Intersect stroke':'Paint stroke')
      },
    }
  })
  return ()=>{}
}

export function interceptSubject(area,ctx) {
  area.addEventListener('pointerdown',e=>{
    const pick=ctx.subjectPick
    if(!pick||e.button!==0)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(!e.isPrimary)return
    const {crop}=ctx.s,rect=area.getBoundingClientRect()
    const x=clamp((e.clientX-rect.left)/rect.width,0,1)
    const y=clamp((e.clientY-rect.top)/rect.height,0,1)
    const click={x:crop.x+x*crop.w,y:crop.y+y*crop.h}
    if(!pick.boxSignal)return pick.select(click)

    const outline=document.createElement('i')
    outline.className='subject-box'
    outline.hidden=true
    area.append(outline)
    const id=e.pointerId
    const events=new AbortController()
    const options={signal:events.signal}
    function update(ev) {
      if(ev.pointerId!==id)return
      const u=clamp((ev.clientX-rect.left)/rect.width,0,1)
      const v=clamp((ev.clientY-rect.top)/rect.height,0,1)
      const l=Math.min(x,u),t=Math.min(y,v),w=Math.abs(x-u),h=Math.abs(y-v)
      outline.hidden=w*rect.width<5||h*rect.height<5
      if(outline.hidden)return click
      Object.assign(outline.style,{left:l*100+'%',top:t*100+'%',width:w*100+'%',height:h*100+'%'})
      return {box:[crop.x+l*crop.w,crop.y+t*crop.h,w*crop.w,h*crop.h]}
    }
    function finish(ev) {
      if(ev.pointerId!==undefined&&ev.pointerId!==id)return
      const point=ev.type==='pointerup'&&update(ev)
      events.abort()
      outline.remove()
      if(area.hasPointerCapture(id))area.releasePointerCapture(id)
      if(point&&ctx.subjectPick===pick&&area.isConnected)pick.select(point)
    }
    area.setPointerCapture(id)
    area.addEventListener('pointermove',update,options)
    for(const type of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(type,finish,options)
    pick.boxSignal.addEventListener('abort',finish,options)
    window.addEventListener('blur',finish,options)
  },true)
}
