import {isShown} from '../../lib/compose/document-layer.js'
import {$,notify} from '../shell.js'
import {previewMenu} from '../display.js'
import {wheelPixels} from '../wheel.js'
import {brushCursor} from './brush-cursor.js'
import {createCompositor,layerBounds} from '../../render/compose/index.js'
import {tintMask} from '../../lib/compose/selection.js'
import {syncRetouch} from './retouch.js'
import {gestures} from './gestures.js'
import {isSelection} from './shell.js'

const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
const ratio=()=>Math.min(2,devicePixelRatio||1)

export function localPoint(layer,point){
  const r=-layer.rotation*Math.PI/180
  const x=(point.x-layer.x)/layer.scale,y=(point.y-layer.y)/layer.scale
  const box=layerBounds(layer)
  return {
    x:.5+(x*Math.cos(r)-y*Math.sin(r))/box.width*(layer.flipX?-1:1),
    y:.5+(x*Math.sin(r)+y*Math.cos(r))/box.height*(layer.flipY?-1:1)
  }
}

export function createBoard(s){
  const board=$('cp-board'),page=$('cp-page'),frame=$('cp-frame')
  const tint=$('cp-tint')
  const cursor=brushCursor(s,board)
  const view={x:0,y:0,k:1,fit:true}
  let raf=0,tinted,lastError
  const paint=()=>{if(!raf)raf=requestAnimationFrame(draw)}
  const showOverlay=()=>s.overlay&&!s.focus&&isSelection(s.tool)

  // Canvas color space is fixed by its first context. Recreate the stage
  // and cached tiles together when Develop changes mode or Auto follows
  // the window to a different monitor. Retain sources and history.
  const display=s.ctx.display
  const menu=previewMenu('cp-preview-space')
  const badge=$('cp-space').parentElement
  badge.append(menu)
  let requested
  function stage(){
    const wide=display?.mode==='display-p3'||display?.mode==='auto'&&display.wideScreen
    const colorSpace=wide?'display-p3':'srgb'
    menu.value=display?.mode||'auto'
    if(requested===colorSpace)return
    let canvas=$('cp-canvas')
    if(requested){
      const next=canvas.cloneNode(false)
      canvas.replaceWith(next)
      canvas.width=0
      canvas=next
      s.renderer.dispose()
    }
    s.renderer=createCompositor(canvas,{colorSpace})
    requested=colorSpace
    const label=$('cp-space')
    const p3=s.renderer.colorSpace==='display-p3'
    label.textContent=p3?'P3':'sRGB'
    label.title=p3?'Display P3 preview'+(display.wideScreen?'':'. This screen may limit some colors.'):
      wide?'sRGB preview. Display P3 could not be verified.':'sRGB preview'
    menu.title='Preview color space · '+label.title
    menu.setAttribute('aria-description',label.title)
    badge.classList.toggle('wide',p3)
    canvas.setAttribute('aria-label','Composite image · '+label.title)
  }
  stage()
  if(display){
    const previous=display.onchange
    display.onchange=()=>{
      previous?.()
      paint()
    }
    s.signal.addEventListener('abort',()=>{display.onchange=previous})
  }

  function sync(){
    const {doc,layer:l}=s
    const {width:w,height:h}=layerBounds(l)
    const scale=l.scale*view.k
    const width=w*scale,height=h*scale
    const pos={width:width+'px',height:height+'px',left:l.x*view.k+'px',top:l.y*view.k+'px',
      transform:'translate(-50%,-50%) rotate('+l.rotation+'deg)'}
    frame.hidden=s.tool!=='move'||l.type==='adjustment'||l.locked||!isShown(l)||s.focus
    Object.assign(frame.style,pos)
    syncRetouch(s,pos,scale)
    if(s.tool==='retouch')cursor.sync()
    const removal=s.removeBrush||(!s.removal?.preview&&s.removal?.mask)
    tint.hidden=!removal&&(!showOverlay()||!(s.stroke||l.mask)||!isShown(l))
    if(!tint.hidden){
      const key=removal||l.mask
      if(tinted!==key||s.stroke||s.removeBrush){
        tinted=s.stroke||s.removeBrush?null:key
        const display=tintMask(removal||s.stroke||s.sources.get(l.mask),removal?'#ff5062':undefined,tint.firstElementChild)
        if(display!==tint.firstElementChild)tint.replaceChildren(display)
        const shield=removal&&(s.removeBrush?s.removeShield:s.removal.protection)
        const overlay=tint.children[1]
        if(shield){
          const protectedArea=tintMask(shield,'#50e5d1',overlay)
          if(protectedArea!==overlay){
            overlay?.remove()
            tint.append(protectedArea)
          }
        }else overlay?.remove()
      }
      Object.assign(tint.style,{...pos,transform:pos.transform+' scale('+(l.flipX?-1:1)+','+(l.flipY?-1:1)+')'})
    }else if(tint.firstElementChild){
      tint.replaceChildren()
      tinted=null
    }
    $('cp-size').textContent=doc.width+' × '+doc.height
    $('cp-zoom').textContent=view.fit?'Fit':Math.round(view.k*100)+'%'
    board.dataset.tool=s.removal?.preview?'hand':s.tool
    if(s.dragging){
      for(const key of ['x','y','scale','rotation']){
        const field=$('cp-inspector').querySelector('[data-field="'+key+'"]')
        if(field)field.value=Number((l[key]*(key==='scale'?100:1)).toFixed(1))
      }
    }
  }

  function draw(){
    raf=0
    let doc=s.removal?.preview&&!s.removal.before?s.removal.preview:s.doc
    const {layer:l}=s
    const scale=Math.min(1,view.k*ratio(),3072/Math.max(doc.width,doc.height))
    const width=Math.max(1,Math.round(doc.width*scale)),height=Math.max(1,Math.round(doc.height*scale))
    if(s.painting){
      s.sources.set(s.painting,s.painting)
      doc={...doc,layers:doc.layers.map(v=>v===l?{...v,asset:s.painting}:v)}
    }else if(showOverlay()||s.stroke){
      const mask=showOverlay()?null:s.stroke
      if(mask)s.sources.set(mask,mask)
      doc={...doc,layers:doc.layers.map(v=>v===l?{...v,mask}:v)}
    }
    try{
      if(s.removeBrush)return sync()
      stage()
      s.renderer.draw(doc,s.sources,{width,height})
      sync()
      lastError=null
    }catch(error){
      if(lastError!==error.message)notify(error.message,6000)
      lastError=error.message
    }finally{
      if(s.stroke)s.sources.delete(s.stroke)
      if(s.painting)s.sources.delete(s.painting)
    }
  }

  function layout(){
    const w=board.clientWidth,h=board.clientHeight
    if(!w||!h)return
    const compact=w<500||h<380
    const pad=compact?19:46
    frame.classList.toggle('cp-compact',compact)
    const {doc}=s
    if(view.fit){
      view.k=Math.max(.0001,Math.min((w-2*pad)/doc.width,(h-2*pad)/doc.height))
      view.x=(w-doc.width*view.k)/2
      view.y=(h-doc.height*view.k)/2
    }
    const width=doc.width*view.k,height=doc.height*view.k
    view.x=clamp(view.x,Math.min(48,width/2)-width,w-Math.min(48,width/2))
    view.y=clamp(view.y,Math.min(48,height/2)-height,h-Math.min(48,height/2))
    Object.assign(page.style,{left:view.x+'px',top:view.y+'px',width:width+'px',height:height+'px'})
    paint()
  }

  function position(e){
    const r=board.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function point(pos){
    return {x:(pos.x-view.x)/view.k,y:(pos.y-view.y)/view.k}
  }
  function zoom(factor,pos={x:board.clientWidth/2,y:board.clientHeight/2},anchor=point(pos)){
    view.fit=false
    view.k=clamp(view.k*factor,.005,Math.max(16,Math.min(board.clientWidth/s.doc.width,board.clientHeight/s.doc.height)))
    view.x=pos.x-anchor.x*view.k
    view.y=pos.y-anchor.y*view.k
    layout()
  }
  function fit(){
    view.fit=true
    layout()
  }
  board.onwheel=e=>{
    e.preventDefault()
    if(s.dragging||s.busy)return
    const delta=wheelPixels(e)
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&(s.tool==='brush'||s.tool==='paint'||s.tool==='retouch')){
      if(!delta||cursor.resize(0,delta,position(e)))return
    }
    if(e.altKey||e.ctrlKey||e.metaKey||Math.abs(delta)>=40){
      const rate=e.ctrlKey ? .018 : e.altKey ? .003 : .002
      if(delta)zoom(Math.exp(-clamp(delta*rate,-.4,.4)),position(e))
    }else if(!view.fit){
      view.x-=e.deltaX
      view.y-=e.deltaY
      layout()
    }else if(delta)zoom(Math.exp(-delta*.005),position(e))
  }
  const observer=new ResizeObserver(layout)
  observer.observe(board)
  s.signal.addEventListener('abort',()=>{
    observer.disconnect()
    cancelAnimationFrame(raf)
  })
  const api={paint,layout,fit,zoom,point,position,view,cursor}
  const controls=gestures(s,api,board,localPoint)
  return {...api,...controls}
}
