import {opticalDrag,showOptics} from './optics.js'
import {addSample} from './points.js'
import {$,clamp,drag,cancelDrag,dragActive} from './shell.js'
import {setupGeometryOverlay} from './geometry.js'
import {sampleRGB} from './histogram.js'
import {sampleColor} from './display.js'
import {pinSample} from './inspector.js'
import {wheelPixels} from './wheel.js'
import {icon} from './icons.js'
import {dimensions} from '../render/geometry.js'

// Wheel and step zoom can land between presets. Keep one matching option so
// the picker and assistive technology announce the same value as the canvas.
function syncZoomMenu(value){
  const menu=$('zoom')
  menu.querySelector('[data-custom]')?.remove()
  menu.value=value
  if(menu.selectedIndex!==-1)return
  const custom=new Option(value+'%',String(value))
  custom.dataset.custom=''
  menu.add(custom,[...menu.options].find(option=>Number(option.value)>value)??null)
  custom.selected=true
}

export function viewport(ctx,renderer) {
  const stage=$('stage'),surface=$('surface'),overlay=$('overlay')
  let zoom=0,panX=0,panY=0,fit=1,align
  const geometryMode=()=>ctx.mode==='crop'||ctx.mode==='masks'
  const locked=()=>ctx.mode==='crop'
  const canPan=()=>zoom&&!ctx.compare&&
    (ctx.mode==='masks'||ctx.mode==='edit'&&ctx.opticTool&&!ctx.picking&&!ctx.inspecting)
  function releaseHand(){surface.removeAttribute('data-pan')}
  window.addEventListener('keydown',e=>{
    if(e.key!==' '||e.defaultPrevented||!canPan()||e.metaKey||e.ctrlKey||e.altKey||$('dialog').open)return
    if(e.target.closest('input,textarea,select,[contenteditable],summary') ||
      e.target.closest('button')&&!stage.matches(':hover'))return
    e.preventDefault()
    surface.setAttribute('data-pan','')
  })
  window.addEventListener('keyup',e=>{if(e.key===' ')releaseHand()})
  window.addEventListener('blur',releaseHand)
  function layout() {
    if(!ctx.photo) return
    if(!canPan())releaseHand()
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
      cursor:locked()?'default':ctx.sampling||ctx.picking||ctx.inspecting?'crosshair':zoom?'grab':'zoom-in',
    })
    $('zoom-label').firstElementChild.textContent=zoom?zoom+'%':'Fit'
    $('detail-zoom')?.setAttribute('aria-pressed',zoom===100)
    $('zoom').title=zoom?zoom+'%'+(canPan()?' · Hold Space and drag to pan':''):'Fit · '+Math.round(fit*100)+'%'
    $('compare').classList.toggle('active',ctx.compare)
    $('compare').setAttribute('aria-pressed',!!ctx.compare)
    $('compare').disabled=geometryMode()
    $('zoom').disabled=locked()
    $('plus').disabled=locked()||zoom>=400
    $('minus').disabled=locked()||zoom===1
    align?.()
    ctx.setResolution(zoom,{width,height,left:Math.max(0,(width-sw)/2-panX),top:Math.max(0,(height-sh)/2-panY),sw,sh})
  }
  new ResizeObserver(layout).observe(stage)
  function setZoom(next,x=0,y=0) {
    if(!ctx.photo || locked()&&next) return
    const z=next?clamp(Math.round(next),1,400):0
    const factor=z/(zoom||fit*100)
    panX=z?panX*factor+x*(1-factor):0
    panY=z?panY*factor+y*(1-factor):0
    if(z!==zoom)syncZoomMenu(z)
    zoom=z
    layout()
  }
  function step(up) {
    const value=zoom||fit*100
    setZoom(up?Math.ceil(value*1.4):Math.floor(value/1.4))
  }
  function pick(value){
    if(value) ctx.inspecting=false
    ctx.picking=value
    $('picker')?.classList.toggle('active',value)
    $('inspect')?.setAttribute('aria-pressed',!!ctx.inspecting)
    if(value) {
      ctx.compare=false
      if(ctx.clipping) ctx.toggleClip()
      rebuild();ctx.draw()
      ctx.notify('Pick a neutral gray area in the photo.')
    }
    layout()
  }

  function rebuild() {
    cancelDrag()
    align=null
    overlay.className=''
    overlay.replaceChildren()
    overlay.onpointerdown=null
    if(geometryMode()) {
      align=setupGeometryOverlay(overlay,ctx)
    } else if(ctx.compare) {
      overlay.innerHTML=`<div class="split"><span>${icon('left',15)}${icon('right',15)}</span></div><b>Before</b><b>After</b>`
      const [line,before,after]=overlay.children
      let position=.5
      // Keep the divider at the same screen position as the image pans behind it.
      align=()=>{
        const rect=surface.getBoundingClientRect(),bounds=stage.getBoundingClientRect()
        const left=Math.max(bounds.left,rect.left)-rect.left
        const top=Math.max(bounds.top,rect.top)-rect.top
        const w=Math.min(bounds.width,rect.width),h=Math.min(bounds.height,rect.height)
        if(!w||!h) return
        const x=left+position*w
        Object.assign(line.style,{left:x+'px',top:top+'px',height:h+'px'})
        before.style.top=after.style.top=top+14+'px'
        before.style.left=left+14+'px'
        after.style.right=rect.width-w-left+14+'px'
        before.hidden=position*w<90
        after.hidden=(1-position)*w<85
        if(ctx.split!==x/rect.width) {ctx.split=x/rect.width;ctx.draw()}
      }
      drag(line,()=>{
        const rect=surface.getBoundingClientRect(),bounds=stage.getBoundingClientRect()
        const left=Math.max(rect.left,bounds.left),w=Math.min(bounds.width,rect.width)
        const inset=Math.min(.5,18/w)
        return {move:e=>{
          position=clamp((e.clientX-left)/w,inset,1-inset)
          align()
        }}
      })
    }
    layout()
    showOptics(ctx)
  }
  drag(surface,e=>{
    const hand=surface.hasAttribute('data-pan')
    if((geometryMode()&&!hand)||e.target.closest('.split')) return
    const rect=surface.getBoundingClientRect()
    if(!hand&&ctx.mode==='edit'&&ctx.opticTool&&!ctx.compare&&!e.shiftKey&&!ctx.picking&&!ctx.inspecting)return opticalDrag(ctx,e,rect)
    if(ctx.mode==='point'&&(ctx.sampling||e.shiftKey)){
      addSample(ctx,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)
      $('point-pin').hidden=true
      return
    }
    if(!hand&&ctx.mode==='edit'&&(ctx.inspecting||e.shiftKey)) {
      pinSample(ctx,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)
      pick(false)
      return
    }
    if(ctx.picking){
      const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height
      const raw=ctx.scene&&ctx.engine.cameraPlan(ctx.scene,ctx.s)
      const wb=raw?ctx.pickRaw(x,y):ctx.engine.neutralBalance(renderer.sampleOriginal(x,y))
      if(!wb) {ctx.notify('Choose a midtone without clipped channels.');return}
      Object.assign(ctx.s,wb)
      pick(false);ctx.notify('White balance applied.');ctx.commit('White balance');ctx.refresh()
      return
    }
    let moved=hand
    const start=[panX,panY]
    return {
      move(ev) {
        const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
        if(Math.hypot(dx,dy)>4) moved=true
        if(!zoom) return
        panX=start[0]+dx;panY=start[1]+dy;layout()
      },
      end(cancelled){
        if(cancelled){panX=start[0];panY=start[1];layout();return}
        if(!moved) setZoom(zoom?0:100,e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2)
      }
    }
  })
  let lastSample=-Infinity
  surface.addEventListener('pointermove',e=>{
    if(e.buttons||!(ctx.mode==='edit'||ctx.sampling)||e.pointerType!=='mouse'||performance.now()-lastSample<80) return
    const rect=surface.getBoundingClientRect()
    lastSample=performance.now()
    if(ctx.sampling) {
      const x=e.clientX-rect.left,y=e.clientY-rect.top
      const rgb=renderer.sample(x/rect.width,y/rect.height).slice(0,3)
      const pin=$('point-pin'),chip=$('live-color')
      if(!chip)return
      pin.hidden=false
      pin.style.left=x+'px';pin.style.top=y+'px'
      chip.textContent=(ctx.display.space==='display-p3'?'P3  ':'RGB  ')+rgb.join('   ')
      chip.style.background=sampleColor(rgb,ctx.display.space)
      pin.style.setProperty('--sample',chip.style.background)
      return
    }
    sampleRGB(renderer.sample((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height),ctx.display.space)
  })
  surface.onpointerleave=()=>{sampleRGB(null);$('point-pin').hidden=true}
  stage.onwheel=e=>{
    if(locked()||!ctx.photo) return
    e.preventDefault()
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&surface.contains(e.target)){
      const width=document.querySelector('[data-wheel-width]')
      const selecting=ctx.subjectPick||ctx.picking||ctx.inspecting||
        ctx.opticTool==='patch'&&ctx.patchSource&&ctx.patchSource===ctx.s.heals[ctx.healIndex]
      if(width&&!selecting&&!ctx.compare&&!surface.hasAttribute('data-pan')){
        if(e.buttons||dragActive())return
        width.dispatchEvent(new CustomEvent('wheel-brush',{detail:wheelPixels(e)}))
        return
      }
    }
    const rect=stage.getBoundingClientRect()
    const current=zoom||fit*100
    const target=current*Math.exp(-clamp(wheelPixels(e)*(e.ctrlKey ? .018 : .003),-.35,.35))
    setZoom(target<=fit*100?0:target,e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2)
  }
  $('zoom').onchange=e=>{
    setZoom(+e.target.value)
    if(!e.target.matches(':focus-visible'))e.target.blur()
  }
  $('plus').onclick=()=>step(true)
  $('minus').onclick=()=>step(false)
  $('full').onclick=()=>{
    const expanded=$('studio').classList.toggle('expanded')
    $('full').setAttribute('aria-pressed',expanded)
    $('full').innerHTML=icon(expanded?'exit':'full',20)
  }
  $('compare').onclick=()=>{
    if(ctx.clipping) ctx.toggleClip()
    ctx.compare=!ctx.compare
    ctx.split=.5
    pick(false)
    rebuild();ctx.draw()
  }
  $('film').onclick=()=>{
    $('strip').hidden=!$('strip').hidden
    $('film').classList.toggle('active',$('strip').hidden)
  }
  return {layout,rebuild,pick,setZoom,fit:()=>setZoom(0),sync:()=>align?.()}
}
