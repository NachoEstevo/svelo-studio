import {cloneEdits} from '../lib/edit-media.js'
import {cameraPanel} from './camera.js'
import {rawDefaults} from '../lib/settings.js'
import {slider} from './controls.js'
import {$,notify} from './shell.js'
import {icon} from './icons.js'

const percent=x=>x>0&&x<.0005?'<0.1%':(100*x).toFixed(1)+'%'

export function showMeter(ctx) {
  if(!$('raw-meter'))return
  const reading=ctx.meter()
  if(!reading)return
  const {aboveWhite,clipped}=reading
  $('raw-meter').textContent=percent(aboveWhite)+' over white'
  $('raw-clip').textContent=clipped===null?'Unavailable':percent(clipped)
}

export function rawPanel(panel,ctx) {
  if(!ctx.scene&&!ctx.photo.rawVersion)return
  const section=document.createElement('section')
  section.className='raw-panel'
  panel.append(section)
  if(!ctx.scene){
    section.innerHTML='<div class="row"><span>Legacy RAW</span><button class="outline" id="redevelop">Make linear copy</button></div>'
    $('redevelop').onclick=async e=>{
      const button=e.currentTarget
      button.disabled=true
      button.textContent='Developing…'
      const {photo,library}=ctx
      try {
        const blob=await library.original(photo.id)
        const file=new File([blob],photo.name.replace(/(\.[^.]+)?$/,' - Linear$1'),{type:blob.type})
        const data={...cloneEdits(photo.data),process:'scene'}
        const copy=await library.add(file,true,{source:photo,rating:photo.rating,data})
        if(ctx.photo===photo)await ctx.select(copy)
        else ctx.gallery()
        notify('Linear copy added. The earlier edit is unchanged.')
      } catch(error){notify(error.message,6000)}
      finally{button.disabled=false;button.textContent='Make linear copy'}
    }
    return
  }
  const scene=ctx.scene
  section.innerHTML=`<details id="raw-controls">
    <summary><b>RAW</b><strong id="raw-status">${ctx.rawStatus||'Scene linear'}</strong><span id="raw-meter"></span>${icon('down',15)}</summary>
    <div class="camera-slot"></div>
    <div class="row sensor-readout"><span>Estimated clipping</span><span id="raw-clip"></span></div>
    <label class="row"><span>Highlight guide</span><input type="checkbox" id="raw-warning"></label>
    <p class="hint"><i class="over-white"></i>Above white before roll-off${scene.clipLevels?'<br><i class="sensor-clip"></i>Likely clipped camera channel':''}</p>
    <div class="raw-adjustments"></div>
    <div class="row raw-wb"><span>${scene.whiteBalanceSource==='camera'?'Camera WB':scene.whiteBalanceSource==='monochrome'?'Monochrome':'Auto WB'}</span>
      <span>${scene.whiteBalanceSource==='camera'?scene.whiteBalance.map(v=>v.toFixed(2)).join(' · '):''}</span></div>
    <button class="outline" id="as-shot">Reset white balance</button>
  </details>`
  const details=$('raw-controls')
  cameraPanel(section.querySelector('.camera-slot'),ctx)
  details.open=!!ctx.rawOpen
  details.ontoggle=()=>{
    if(!details.isConnected)return
    ctx.rawOpen=details.open
    if(!details.open&&ctx.rawWarning){
      ctx.rawWarning=warning.checked=false
      ctx.draw()
    }
  }
  const warning=$('raw-warning')
  warning.checked=!!ctx.rawWarning
  warning.onchange=()=>{
    if(warning.checked&&ctx.clipping)ctx.toggleClip()
    ctx.rawWarning=warning.checked
    ctx.draw()
  }
  const controls=section.querySelector('.raw-adjustments')
  slider(controls,ctx,ctx.s,'rolloff',{name:'Highlight roll-off',range:[0,100],reset:rawDefaults.rolloff})
  if(scene.clipLevels){
    if(scene.whiteBalanceSource==='camera'){
      slider(controls,ctx,ctx.s,'reconstruction',{name:'Reconstruct channels',range:[0,100]})
      controls.lastChild.title='Estimate missing color from nearby pixels and surviving channels. Fully clipped pixels stay unchanged.'
      if(ctx.s.recoveryLegacy){
        const upgrade=document.createElement('button')
        upgrade.className='outline'
        upgrade.textContent='Use updated recovery'
        upgrade.title='Reduce color fringes at clipped edges. Undo to return to the saved rendering.'
        upgrade.onclick=()=>{
          ctx.s.recoveryLegacy=false
          ctx.commit('Update channel recovery')
          ctx.refresh()
        }
        controls.append(upgrade)
      }
    }
    slider(controls,ctx,ctx.s,'recovery',{name:'Highlight color blend',range:[0,100],reset:rawDefaults.recovery})
    const hint=scene.whiteBalanceSource==='camera'?'Reconstruct missing color, then blend to soften casts.':'Blend to soften color casts.'
    controls.insertAdjacentHTML('beforeend','<p class="hint">'+hint+' Check edges at 100% zoom.</p>')
  }
  $('as-shot').onclick=()=>{
    ctx.s.kelvin=ctx.s.wbTint=ctx.s.temperature=ctx.s.tint=0
    ctx.commit('Reset camera white balance')
    ctx.refresh()
  }
  showMeter(ctx)
}
