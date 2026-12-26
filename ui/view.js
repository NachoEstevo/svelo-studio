import {$,clamp,drag} from './shell.js'
import {setupGeometryOverlay} from './geometry.js'
import {icon} from './icons.js'
import {dimensions} from '../render/geometry.js'

export function viewport(ctx,renderer) {
  const stage=$('stage'),surface=$('surface'),overlay=$('overlay')
  let zoom=0,panX=0,panY=0,fit=1,align
  const locked=()=>ctx.mode==='crop'||ctx.mode==='masks'
  function layout() {
    if(!ctx.photo) return
    const {width:w,height:h}=dimensions(ctx.photo.width,ctx.photo.height,ctx.mode==='crop'?{rotation:ctx.s.rotation}:ctx.s)
    const {clientWidth:sw,clientHeight:sh}=stage
    const gutter=parseFloat(getComputedStyle(stage).paddingLeft)
    const expanded=$('studio').classList.contains('expanded')
    fit=Math.min((sw-2*gutter)/w,(sh-(expanded?2:1.25)*gutter)/h)
    const scale=zoom?zoom/100:fit
    const width=w*scale,height=h*scale
    const x=Math.max(0,(width-sw)/2),y=Math.max(0,(height-sh)/2)
    panX=clamp(panX,-x,x)
    panY=clamp(panY,-y,y)
    Object.assign(surface.style,{
      width:width+'px',height:height+'px',
      transform:`translate(${panX-width/2}px,${panY-height/2+(zoom||expanded?0:gutter*.28)}px)`,
      cursor:locked()?'default':ctx.picking?'crosshair':zoom?'grab':'zoom-in',
    })
    $('zoom-label').firstElementChild.textContent=zoom?zoom+'%':'Ajustar'
    $('zoom').value=zoom
    $('compare').classList.toggle('active',ctx.compare)
    $('compare').disabled=locked()
    $('zoom').disabled=locked()
    $('plus').disabled=locked()||zoom>=400
    $('minus').disabled=locked()||zoom===1
    align?.()
  }
  new ResizeObserver(layout).observe(stage)
  function setZoom(next,x=0,y=0) {
    if(!ctx.photo || locked()&&next) return
    const z=next?clamp(Math.round(next),1,400):0
    const factor=z/(zoom||fit*100)
    panX=z?panX*factor+x*(1-factor):0
    panY=z?panY*factor+y*(1-factor):0
    zoom=z
    layout()
    ctx.setResolution(zoom)
  }
  function step(up) {
    const value=zoom||fit*100
    setZoom(up?Math.ceil(value*1.4):Math.floor(value/1.4))
  }
  function pick(value){
    ctx.picking=value
    $('picker')?.classList.toggle('active',value)
    if(value) {
      ctx.compare=false
      ctx.clipping=false
      document.querySelector('.graph')?.classList.remove('warning')
      rebuild();ctx.draw()
      ctx.notify('Elegí un punto gris neutro en la foto.')
    }
    layout()
  }

  function rebuild() {
    align=null
    overlay.className=''
    overlay.replaceChildren()
    overlay.onpointerdown=null
    if(locked()) {
      align=setupGeometryOverlay(overlay,ctx)
    } else if(ctx.compare) {
      overlay.innerHTML=`<div class="split"><span>${icon('left',15)}${icon('right',15)}</span></div><b>Antes</b><b>Después</b>`
      const line=overlay.firstChild
      align=()=>line.style.left=(ctx.split*100)+'%'
      drag(line,()=>{
        const rect=surface.getBoundingClientRect()
        return {move:e=>{
          ctx.split=clamp((e.clientX-rect.left)/rect.width,.01,.99)
          align();ctx.draw()
        }}
      })
    }
    layout()
  }
  drag(surface,e=>{
    if(locked()||e.target.closest('.split')) return
    const rect=surface.getBoundingClientRect()
    if(ctx.picking){
      const rgba=renderer.sampleOriginal(ctx.s,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)
      const wb=rgba&&ctx.engine.neutralBalance(rgba)
      if(!wb) {ctx.notify('Elegí un tono medio sin recorte.');return}
      Object.assign(ctx.s,wb)
      pick(false);ctx.notify('Balance de blancos aplicado.');ctx.commit('Balance de blancos');ctx.refresh()
      return
    }
    let moved=false
    const start=[panX,panY]
    return {
      move(ev) {
        const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
        if(Math.hypot(dx,dy)>4) moved=true
        if(!zoom) return
        panX=start[0]+dx;panY=start[1]+dy;layout()
      },
      end(){
        if(!moved) setZoom(zoom?0:100,e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2)
      }
    }
  })
  stage.onwheel=e=>{
    if(locked()||!ctx.photo) return
    e.preventDefault()
    const rect=stage.getBoundingClientRect()
    const current=zoom||fit*100
    const target=current*Math.exp(-clamp(e.deltaY*(e.ctrlKey ? .018 : .003),-.35,.35))
    setZoom(target<=fit*100?0:target,e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2)
  }
  $('zoom').onchange=e=>setZoom(+e.target.value)
  $('plus').onclick=()=>step(true)
  $('minus').onclick=()=>step(false)
  $('full').onclick=()=>{
    const expanded=$('studio').classList.toggle('expanded')
    $('full').innerHTML=icon(expanded?'exit':'full',20)
  }
  $('compare').onclick=()=>{
    ctx.compare=!ctx.compare
    if(ctx.compare&&ctx.clipping) ctx.toggleClip()
    ctx.split=.5
    pick(false)
    rebuild();ctx.draw()
  }
  $('film').onclick=()=>{
    $('strip').hidden=!$('strip').hidden
    $('film').classList.toggle('active',$('strip').hidden)
  }
  return {layout,rebuild,pick,fit:()=>setZoom(0),sync:()=>align?.()}
}
