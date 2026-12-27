import {clamp,drag,$} from './shell.js'
import {slider,tabs} from './controls.js'
import {button} from './icons.js'
import {newMask} from '../lib/geo.js'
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

export function brushPanel(parent,ctx,m){
  const brush=ctx.brush??={size:12,feather:60,flow:100,mode:'add'}
  const ops=['add','erase','intersect']
  tabs(parent,['Paint','Erase','Intersect'],ops.indexOf(brush.mode),i=>{brush.mode=ops[i]})
  for(const [key,label,min,reset] of [['size','Size',1,12],['feather','Feather',0,60],['flow','Flow',1,100]]){
    slider(parent,ctx,brush,key,{name:label,range:[min,100],reset})
  }
  parent.insertAdjacentHTML('beforeend','<p class="hint">Pen pressure controls width and flow. Hold Alt to erase.</p>')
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
      if(ctx.subjectPick===sample)ctx.subjectPick=null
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
      ctx.subjectPick=sample
      ctx.cancelSelection=cancel
    }
  }
  for(const [key,label,max] of [['low','Dark limit',100],['high','Bright limit',100],['hue','Hue center',360],['width','Hue width',180],['softness','Softness',100]]){
    sync[key]=slider(d,ctx,values,key,{name:label,range:[key==='width'?1:0,max],reset:base[key],label:'Mask · '+label,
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
  area.classList.add('brush-area')
  area.innerHTML='<i id="brush-tip" hidden></i>'
  const tip=area.firstChild
  function position(e) {
    const rect=area.getBoundingClientRect()
    tip.hidden=false
    tip.style.left=(e.clientX-rect.left)+'px'
    tip.style.top=(e.clientY-rect.top)+'px'
    tip.style.width=Math.min(rect.width/crop.w,rect.height/crop.h)*brush.size/100+'px'
    return [crop.x+crop.w*clamp((e.clientX-rect.left)/rect.width,0,1),
            crop.y+crop.h*clamp((e.clientY-rect.top)/rect.height,0,1),
            e.pointerType==='pen'?clamp(e.pressure,.08,1):1]
  }
  area.addEventListener('pointermove',position)
  area.onpointerleave=()=>{tip.hidden=true}
  drag(area,e=>{
    if(!m.enabled){ctx.notify('Show the mask before painting.');return}
    const mode=e.altKey?'erase':brush.mode
    if(mode!=='add'&&!m.strokes.length&&!m.bitmap){ctx.notify('Paint a selection first.');return}
    const stroke={...brush,mode,points:[position(e)]}
    m.strokes.push(stroke)
    ctx.showMask=true
    const show=$('show-mask')
    if(show)show.checked=true
    ctx.draw()
    return {
      move(ev){
        const pt=position(ev)
        const prev=stroke.points.at(-1)
        if(Math.hypot(prev[0]-pt[0],prev[1]-pt[1])<.0006)return
        stroke.points.push(pt)
        ctx.draw()
      },
      end(){ctx.commit(mode==='erase'?'Erase stroke':mode==='intersect'?'Intersect stroke':'Paint stroke')},
    }
  })
  return ()=>{}
}

export function interceptSubject(area,ctx) {
  area.addEventListener('pointerdown',e=>{
    if(!ctx.subjectPick||e.button!==0)return
    e.preventDefault()
    e.stopImmediatePropagation()
    const {crop}=ctx.s,rect=area.getBoundingClientRect()
    ctx.subjectPick({x:crop.x+(e.clientX-rect.left)/rect.width*crop.w,
      y:crop.y+(e.clientY-rect.top)/rect.height*crop.h})
  },true)
}
