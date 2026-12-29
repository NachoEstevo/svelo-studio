import {isShown} from '../../lib/compose/document-layer.js'
import {$,notify} from '../shell.js'
import {canMask,selectAt,stroke} from './masks.js'
import {removeGesture,removing} from './remove.js'
import {retouchStroke} from './retouch.js'
import {paintStroke} from './paint.js'
import {isSelection} from './shell.js'
import {pick} from './layers.js'
import {layerBounds} from '../../render/compose/index.js'
import {layout as contentLayout,paint} from '../../render/compose/content.js'
import {updateLayer} from '../../lib/compose/document.js'
import {createMask,gradient} from '../../lib/compose/selection.js'

const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x)
const clamp=v=>Math.max(0,Math.min(1,v))
const inside=p=>p.x===clamp(p.x)&&p.y===clamp(p.y)
const bounded=p=>({x:clamp(p.x),y:clamp(p.y)})
const mean=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const pos=p=>p.x+' '+p.y
function trace(points,shape,rotation){
  const start=points[0],last=points.at(-1)
  const turn=shape==='lasso'?0:rotation,r=-turn*Math.PI/180
  const x=last.x-start.x,y=last.y-start.y
  const end={x:start.x+x*Math.cos(r)-y*Math.sin(r),y:start.y+x*Math.sin(r)+y*Math.cos(r)}
  const dx=Math.abs(start.x-end.x)/2,dy=Math.abs(start.y-end.y)/2,c=mean(start,end)
  let d='M'+pos(start)+'H'+end.x+'V'+end.y+'H'+start.x+'Z'
  if(shape==='lasso')d='M'+points.map(pos).join('L')+'Z'
  if(shape==='linear'||shape==='radial'){
    const r=distance(start,end)
    d='M'+pos(start)+'L'+pos(end)
    if(shape==='radial'&&r)d+=`M${start.x-r} ${start.y}a${r} ${r} 0 1 0 ${r*2} 0a${r} ${r} 0 1 0 ${-r*2} 0`
  }
  if(shape==='ellipse')d=`M${c.x-dx} ${c.y}a${dx} ${dy} 0 1 0 ${dx*2} 0a${dx} ${dy} 0 1 0 ${-dx*2} 0`
  const shapeEl=$('cp-boundary')
  for(const path of shapeEl.children){
    path.setAttribute('d',d)
    path.setAttribute('transform','rotate('+turn+' '+pos(start)+')')
  }
  shapeEl.removeAttribute('hidden')
}

function snap(s,v,canvas,span,zoom,axis){
  let match
  if(s.snap){
    for(const n of [canvas/2,span/2,canvas-span/2]){
      if(Math.abs(v-n)*zoom<6){match=n;break}
    }
  }
  const line=$('cp-snap-'+axis)
  line.hidden=match===undefined
  if(!line.hidden)line.style[axis==='x'?'left':'top']=(match===canvas/2?50:match===span/2?0:100)+'%'
  return match??v
}

function move(s,origin,start,handle,k){
  const l=s.layer,box=layerBounds(l),doc=s.doc
  function preview(changes){
    s.transformPreview=updateLayer(doc,l.id,changes)
    s.board.paint()
  }
  const radians=l.rotation*Math.PI/180
  const cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians))
  const w=(box.width*cos+box.height*sin)*l.scale,h=(box.height*cos+box.width*sin)*l.scale
  return {
    update(p,screen,e){
      if(handle==='rotate'){
        let rotation=l.rotation+(angle(l,p)-angle(l,origin))*180/Math.PI
        rotation=(rotation+540)%360-180
        if(e.shiftKey)rotation=Math.round(rotation/15)*15
        preview({rotation})
      }else if(handle){
        const scale=l.scale*distance(l,p)/Math.max(.0001,distance(l,origin))
        preview({scale:Math.max(.001,Math.min(1024,scale))})
      }else{
        let x=l.x+p.x-origin.x,y=l.y+p.y-origin.y
        const horizontal=Math.abs(screen.x-start.x)>Math.abs(screen.y-start.y)
        const freezeX=e.shiftKey&&!horizontal,freezeY=e.shiftKey&&horizontal
        if(freezeX||e.altKey)$('cp-snap-x').hidden=true
        else x=snap(s,x,s.doc.width,w,k,'x')
        if(freezeY||e.altKey)$('cp-snap-y').hidden=true
        else y=snap(s,y,s.doc.height,h,k,'y')
        if(freezeX)x=l.x
        if(freezeY)y=l.y
        preview({x,y})
      }
    },
    finish(cancel){
      const next=s.transformPreview
      s.transformPreview=null
      if(!next)return
      if(cancel||next===doc)return s.refresh()
      s.change(next,handle==='rotate'?'Rotate layer':handle?'Scale layer':'Move layer')
    }
  }
}

export function gestures(s,api,board,localPoint){
  const {view,position,point,layout}=api
  const {cursor}=api
  const sample=document.createElement('canvas')
  sample.width=sample.height=1
  const alpha=sample.getContext('2d',{willReadFrequently:true})
  const fingers=new Map()
  let drag,pinch,initialLayer,hand=false
  function hit(layer,docPoint,asMask=false){
    if(!isShown(layer)||layer.locked&&!asMask||layer.type==='adjustment')return false
    const p=localPoint(layer,docPoint)
    if(!inside(p))return false
    if(layer.clipTo){
      const base=s.doc.layers.find(l=>l.id===layer.clipTo)
      if(!hit(base,docPoint,true))return false
    }
    if(asMask&&layer.type==='text'){
      alpha.clearRect(0,0,1,1)
      alpha.save()
      paint(alpha,layer,contentLayout(layer),null,{sx:1,sy:1,x:docPoint.x-.5,y:docPoint.y-.5})
      alpha.restore()
      if(alpha.getImageData(0,0,1,1).data[3]<16)return false
    }
    for(const asset of [layer.mask,layer.asset]){
      if(!asset)continue
      const src=s.sources.get(asset)
      alpha.clearRect(0,0,1,1)
      alpha.drawImage(src,Math.floor(p.x*src.width),Math.floor(p.y*src.height),1,1,0,0,1,1)
      if(alpha.getImageData(0,0,1,1).data[3]<16)return false
    }
    return true
  }
  function start(e,screen){
    const origin=point(screen)
    if(hand||s.tool==='hand'||e.button===1||s.removal?.preview){
      const {x,y}=view
      board.classList.add('cp-panning')
      return {update(_,p){
        view.x=x+p.x-screen.x
        view.y=y+p.y-screen.y
        view.fit=false
        layout()
      }}
    }
    if(removing(s)){
      const layer=s.layer,toLocal=p=>localPoint(layer,p)
      const first=toLocal(origin)
      if(!inside(first))return
      return removeGesture(s,first,screen,e,toLocal,trace)
    }
    if(s.tool==='retouch')return retouchStroke(s,origin,e,localPoint)
    if(s.tool==='paint'){
      const first=localPoint(s.layer,origin)
      if(!inside(first))return
      const active=paintStroke(s,first,view.k,s.prefs.paintErase!==e.altKey)
      return {update:p=>active.draw(localPoint(s.layer,p)),finish:active.finish}
    }
    if(isSelection(s.tool)){
      if(!canMask(s))return
      const toLocal=p=>localPoint(s.layer,p)
      const first=toLocal(origin)
      if(!inside(first))return
      if(s.tool==='brush'){
        const active=stroke(s,first,view.k,s.prefs.erase!==e.altKey)
        return {update:p=>active.draw(toLocal(p)),finish:active.finish}
      }
      const path=[first],points=[screen]
      const area=s.tool==='shape',box=s.tool==='subject'&&s.prefs.kind==='subject'
      const ramp=area&&['linear','radial'].includes(s.prefs.shape)
      const {width,height}=layerBounds(s.layer)
      const scale=Math.min(1,960/Math.max(width,height))
      const preview=ramp&&s.prefs.combine==='replace'?createMask(width*scale,height*scale):null
      return {
        update(p,screen){
          if(!area&&!box)return
          path.push(toLocal(p))
          points.push(screen)
          trace(points,area?s.prefs.shape:'rectangle',s.layer.rotation)
          if(preview){
            s.stroke=gradient(preview,s.prefs.shape,first,path.at(-1))
            api.paint()
          }
        },
        finish(cancel){
          if(preview)s.stroke=null
          if(cancel)return
          const moved=points.some(p=>distance(p,screen)>4)
          if(area&&!moved||ramp&&distance(points.at(-1),screen)<3)return
          selectAt(s,first,box&&moved?bounded(path.at(-1)):null,path)
        }
      }
    }
    const handle=e.target.dataset.grip
    if(!handle){
      const clipped=s.doc.layers.some(l=>l.clipTo===s.layer.id)
      const target=clipped&&hit(s.layer,origin)?s.layer:s.doc.layers.findLast(l=>hit(l,origin))
      if(!target)return
      pick(s,target.id)
    }
    if(!s.layer.locked&&isShown(s.layer))return move(s,origin,screen,handle,view.k)
  }
  function end(cancel=false){
    if(!drag)return
    const active=drag
    s.dragging=false
    drag=null
    board.classList.remove('cp-panning')
    $('cp-boundary').setAttribute('hidden','')
    $('cp-snap-x').hidden=$('cp-snap-y').hidden=true
    active.finish?.(cancel)
    api.paint()
  }
  board.onpointerdown=e=>{
    if(s.busy&&!s.paintQueue||e.button>1)return
    cursor.dismiss()
    const p=position(e)
    if(s.paintQueue&&(s.afterPaint||e.button!==0||e.target.closest('#cp-stop')||
      p.x<0||p.y<0||p.x>board.clientWidth||p.y>board.clientHeight))return
    e.preventDefault()
    if(!s.paintQueue)board.focus({preventScroll:true})
    e.currentTarget.setPointerCapture(e.pointerId)
    if(!fingers.size)initialLayer=s.layer.id
    fingers.set(e.pointerId,p)
    if(fingers.size===2){
      end(true)
      // The first touch might have picked the photo underneath a text layer.
      if(s.layer.id!==initialLayer)pick(s,initialLayer)
      const [a,b]=fingers.values()
      pinch={anchor:point(mean(a,b)),distance:distance(a,b)||1,k:view.k}
      return
    }
    if(fingers.size>1)return
    try{drag=start(e,p);s.dragging=!!drag}
    catch(error){notify(error.message)}
  }
  board.onpointermove=e=>{
    const p=position(e)
    cursor.move(e.pointerType==='touch'||s.busy&&!s.paintQueue?null:p)
    if(!fingers.has(e.pointerId))return
    fingers.set(e.pointerId,p)
    if(pinch&&fingers.size===2){
      const [a,b]=fingers.values()
      api.zoom(pinch.k*distance(a,b)/pinch.distance/view.k,mean(a,b),pinch.anchor)
    }else if(drag){
      try{drag.update(point(p),p,e)}
      catch(error){notify(error.message);end(true)}
    }
  }
  board.onpointerup=board.onpointercancel=board.onlostpointercapture=e=>{
    const last=fingers.get(e.pointerId)
    if(last&&drag&&e.type==='pointerup'&&distance(position(e),last)>.5)board.onpointermove(e)
    if(!fingers.delete(e.pointerId))return
    if(fingers.size<2)pinch=null
    if(!fingers.size)end(e.type!=='pointerup')
  }
  board.onpointerleave=()=>cursor.move(null)
  // During a paint write the controls are inert like any other operation.
  // Route canvas gestures through the guard until every stroke is committed.
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','pointerleave']){
    $('cp-busy').addEventListener(type,e=>{
      if(s.paintQueue)board['on'+type](e)
    },{signal:s.signal})
  }
  window.addEventListener('blur',()=>{if(s.dragging)s.board.cancel()},{signal:s.signal})
  board.ondblclick=()=>{
    if(s.tool==='move'&&s.layer.type==='text'){
      s.pane()
      $('cp-text')?.select()
    }
    else if(s.tool==='hand')api.fit()
  }
  return {
    hand(value){
      hand=value
      board.classList.toggle('cp-hand',value)
      cursor.sync()
    },
    cancel(){end(true);fingers.clear();pinch=null}
  }
}
