import {addSample} from './points.js'
import {lab,deltaE00} from '../lib/colorimetry.js'
import {$} from './shell.js'
import {button} from './icons.js'

function showPin(ctx) {
  const pin=$('probe-pin')
  pin.hidden=$('inspection').hidden=!ctx.probe
  if(!ctx.probe) return
  pin.style.left=ctx.probe.x*100+'%'
  pin.style.top=ctx.probe.y*100+'%'
}

export function setupInspector(ctx) {
  showPin(ctx)
  if(!$('inspect')) return
  const tool=$('inspect')
  tool.setAttribute('aria-pressed',!!ctx.inspecting)
  tool.onclick=()=>{
    ctx.inspecting=!ctx.inspecting
    ctx.pick(false)
    if(ctx.inspecting) ctx.notify('Click the photo to pin a color sample.',1800)
  }
}

export function pinSample(ctx,x,y) {
  ctx.inspecting=false
  ctx.probe={x,y}
  $('inspection').innerHTML=`
    <div class="row"><strong>Color sample</strong><span id="delta"></span>
      ${button('close-inspector','Clear sample','x','','',15)}</div>
    <div id="sample-values"></div>
    <p class="hint">5 × 5 preview · sRGB · Lab D65</p>
    ${button('inspect-point','Use this sample in Point Color','point','Edit this color','',14)}`
  $('inspect-point').onclick=()=>{
    const {x,y}=ctx.probe
    ctx.switchMode('point')
    ctx.sampling='add'
    addSample(ctx,x,y)
  }
  $('close-inspector').onclick=()=>{
    ctx.probe=null
    showPin(ctx)
  }
  showPin(ctx)
  ctx.draw()
}

function reading(title,rgb,values) {
  return `<div class="sample-row"><i style="background:rgb(${rgb.join(',')})"></i>
    <span>${title}</span><span>${rgb.join(' ')}</span>
    <span>${values.map(n=>n.toFixed(1)).join(' ')}</span></div>`
}

export function readSample(renderer,{x,y}) {
  const pair=renderer.inspect(x,y)
  if(!pair) {
    $('delta').textContent=''
    $('sample-values').textContent='Choose an opaque point in the visible photo.'
    return
  }
  const a=lab(...pair.before),b=lab(...pair.after)
  $('delta').textContent='ΔE₀₀ '+deltaE00(a,b).toFixed(2)
  $('sample-values').innerHTML=reading('Before',pair.before,a)+reading('After',pair.after,b)
}
