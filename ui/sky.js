import {newSky,readSky,shiftSky,skies,skyUrl} from '../lib/sky.js'
import {orientedRatio} from '../lib/geo.js'
import {prepareSky,skyPosition} from '../render/sky.js'
import {skyBand} from '../render/brush.js'
import {button,icon} from './icons.js'
import {slider} from './controls.js'
import {$,drag} from './shell.js'

export function movingSky(ctx) {
  return ctx.s.sky?.mask===ctx.maskIndex&&ctx.skyTool==='move'
}

function skyChoices(parent,ctx,mask,active) {
  const {s,photo,maskIndex}=ctx
  const area=document.createElement('div')
  area.className='sky-choices'
  area.innerHTML=`<div class="sky-samples">
    ${Object.entries(skies).map(([id,title])=>`<button data-sky="${id}" aria-pressed="${active?.source===id}">
      <img alt="" src="${skyUrl(id)}"><span>${title}</span></button>`).join('')}
    </div>
    <div class="row">
      <input id="sky-file" hidden type="file" accept="image/jpeg,image/png,image/webp">
      ${button('sky-upload','Use your own sky · JPEG, PNG or WebP','plus','Add sky','outline',15)}
      ${active?button('sky-remove','Restore the original sky and keep the selection','reset','Restore original','',15):''}
    </div><p class="hint" role="status" hidden></p>`
  parent.append(area)
  const status=area.lastElementChild
  const buttons=area.querySelectorAll('button')
  async function select(source,file){
    if(!mask.enabled)return ctx.notify('Show the mask before replacing the sky.')
    const valid=()=>area.isConnected&&ctx.s===s&&ctx.photo===photo&&ctx.maskIndex===maskIndex
    status.hidden=false
    status.textContent='Preparing sky…'
    buttons.forEach(b=>b.disabled=true)
    try {
      if(file)source=await readSky(file)
      if(!valid())return
      const next=active?{...active,source}:newSky(maskIndex,source,skyBand(mask,orientedRatio(photo,s)))
      await prepareSky(next)
      if(!valid())return
      s.sky=next
      ctx.showMask=false
      ctx.skyTool='move'
      ctx.commit((active?'Change sky':'Replace sky')+' · '+(skies[source]||'Custom'))
      ctx.refresh()
    }catch(e){
      if(valid()){
        status.textContent=e.message
        buttons.forEach(b=>b.disabled=false)
      }
    }
  }
  for(const b of area.querySelectorAll('[data-sky]'))b.onclick=()=>select(b.dataset.sky)
  const input=$('sky-file')
  $('sky-upload').onclick=()=>input.click()
  input.onchange=()=>{
    if(input.files[0])select(null,input.files[0])
    input.value=''
  }
  if(active)$('sky-remove').onclick=()=>{
    s.sky=null
    ctx.skyTool=null
    ctx.showMask=false
    ctx.commit('Restore original sky')
    ctx.refresh()
  }
}

export function skyPanel(parent,ctx,mask){
  const {s,maskIndex}=ctx
  const sky=s.sky?.mask===maskIndex?s.sky:null
  if(!sky&&mask.label&&mask.label!=='Sky')return
  const group=document.createElement('div')
  group.className='sky-tools'
  parent.append(group)
  if(!sky){
    const title=mask.label==='Sky'?'Replace sky':'Use mask for sky'
    group.innerHTML=button('replace-sky',title,'sky',title,'outline',17)
    const open=group.firstElementChild
    open.setAttribute('aria-expanded','false')
    open.insertAdjacentHTML('beforeend',icon('down',14))
    open.onclick=()=>{
      if(!group.lastElementChild.classList.contains('sky-choices')){
        if(s.sky)group.insertAdjacentHTML('beforeend','<p class="hint">Choosing a sky here moves the replacement to this mask.</p>')
        skyChoices(group,ctx,mask)
      }else group.lastElementChild.hidden=!group.lastElementChild.hidden
      open.setAttribute('aria-expanded',String(!group.lastElementChild.hidden))
    }
    return
  }
  const move=movingSky(ctx)
  group.innerHTML=`<div class="row sky-caption"><strong>Sky · ${skies[sky.source]||'Custom'}</strong>
    ${button('sky-flip','Mirror the sky horizontally','flip','Flip','',15)}</div>
    <div class="tabs">
      <button id="sky-move" class="${move?'active':''}">Move sky</button>
      <button id="sky-refine" class="${move?'':'active'}">Refine mask</button>
    </div>`
  const peek=()=>{ctx.showMask=$('show-mask').checked=false}
  const flip=$('sky-flip')
  flip.setAttribute('aria-pressed',String(sky.flip))
  flip.onclick=()=>{
    peek()
    sky.flip=!sky.flip
    flip.setAttribute('aria-pressed',String(sky.flip))
    ctx.commit('Flip sky')
  }
  $('sky-move').onclick=()=>{ctx.skyTool='move';peek();ctx.refresh()}
  $('sky-refine').onclick=()=>{ctx.skyTool='brush';ctx.refresh()}
  if(!move)return
  skyChoices(group,ctx,mask,sky)
  const controls=document.createElement('div')
  group.append(controls)
  const adjust=(target,key,name,range,reset=0)=>slider(target,ctx,sky,key,{
    name,range,reset,label:'Sky · '+name,onInput:peek,
    rollback(){
      const show=ctx.showMask
      return ()=>{ctx.showMask=$('show-mask').checked=show}
    },
  })
  adjust(controls,'amount','Blend',[0,100],100)
  adjust(controls,'exposure','Sky exposure',[-3,3,.01])
  adjust(controls,'scale','Scale',[100,350],112)
  adjust(controls,'light','Match foreground light',[0,100])
  const extra=document.createElement('details')
  extra.className='mask-range'
  extra.innerHTML='<summary>Position, warmth & edges</summary>'
  group.append(extra)
  const syncX=adjust(extra,'x','Horizontal',[-100,100])
  const syncY=adjust(extra,'y','Vertical',[-100,100],-24)
  adjust(extra,'warmth','Sky warmth',[-100,100])
  adjust(extra,'edge','Shift edge',[-100,100])
  group.sync=()=>{syncX();syncY()}
}

export function skyOverlay(area,ctx) {
  area.classList.add('move-sky')
  const {sky,crop}=ctx.s
  drag(area,e=>{
    if(!ctx.s.masks[sky.mask].enabled){ctx.notify('Show the mask to move the sky.');return}
    const layout=skyPosition(sky,orientedRatio(ctx.photo,ctx.s))
    if(!layout)return
    const {x,y}=sky,overlay=ctx.showMask
    const {width,height}=area.getBoundingClientRect()
    ctx.showMask=$('show-mask').checked=false
    ctx.draw()
    return {
      move(event){
        shiftSky(sky,layout,x,y,(event.clientX-e.clientX)*crop.w/width,(event.clientY-e.clientY)*crop.h/height)
        document.querySelector('.sky-tools')?.sync?.()
        ctx.draw()
      },
      end(cancelled){
        if(ctx.s.sky!==sky)return
        if(!cancelled)return ctx.commit('Move sky')
        Object.assign(sky,{x,y})
        ctx.showMask=$('show-mask').checked=overlay
        document.querySelector('.sky-tools')?.sync?.()
        ctx.draw()
      },
    }
  })
  return ()=>{}
}
