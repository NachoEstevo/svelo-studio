import {detail,rawDetailDefaults} from '../lib/settings.js'
import {button} from './icons.js'
import {slider} from './controls.js'
import {$} from './shell.js'

function detailSliders(area,ctx,adaptive) {
  const {s,scene}=ctx
  const hasColor=scene?.whiteBalanceSource!=='monochrome'
  const controls=[]
  let mask
  const add=(group,key,options)=>controls.push(slider(group,ctx,s,key,options))
  function sync() {
    for(const key of ['radius','masking']){
      const row=area.querySelector('.'+key)
      row.classList.toggle('inactive',!s.sharpen)
      row.title=s.sharpen?'':'Increase sharpening to see this adjustment.'
    }
    if(adaptive){
      mask.disabled=!s.sharpen
      if(mask.disabled)ctx.detailMask=false
      mask.setAttribute('aria-pressed',!!ctx.detailMask)
      const row=area.querySelector('.noiseDetail')
      const active=s.denoise||(hasColor&&s.colorNoise)
      row.classList.toggle('inactive',!active)
      row.title=active?'Keep fine texture as noise is reduced.':'Increase noise reduction to see this adjustment.'
    }
  }
  if(adaptive){
    area.innerHTML=`<div class="noise-sliders" role="group" aria-label="Noise reduction">
        <h3>Noise reduction</h3>
      </div>
      <div class="sharpen-sliders" role="group" aria-label="Sharpening">
        <div class="row"><h3>Sharpening</h3>${scene.xtrans?'<small>X-Trans</small>':''}
          ${button('detail-mask','Show sharpening mask','eye','Mask','outline',14)}
        </div>
      </div>`
    const noise=area.firstElementChild,sharp=area.lastElementChild
    mask=sharp.querySelector('#detail-mask')
    mask.title='White areas receive more sharpening. Black areas are protected.'
    mask.onclick=()=>{
      ctx.detailMask=!ctx.detailMask
      mask.setAttribute('aria-pressed',ctx.detailMask)
      ctx.draw()
    }
    add(noise,'denoise',{name:'Luminance',label:'Luminance noise reduction',onInput:sync})
    if(hasColor)add(noise,'colorNoise',{name:'Color',label:'Color noise reduction',range:[0,100],onInput:sync})
    add(noise,'noiseDetail',{name:'Preserve detail',range:[0,100],reset:rawDetailDefaults.noiseDetail})
    add(sharp,'sharpen',{name:'Amount',label:'Sharpening',onInput:sync})
    add(sharp,'radius')
    add(sharp,'masking')
  }else{
    for(const key of detail)slider(area,ctx,s,key,{onInput:sync})
  }
  sync()
  return ()=>{
    for(const update of controls)update()
    sync()
  }
}

export function detailPanel(body,ctx) {
  if(!ctx.scene)return detailSliders(body,ctx,false)
  body.innerHTML=`<div class="row detail-tools">
      <select id="detail-mode" aria-label="Detail processing">
        <option value="adaptive">Adaptive</option>
        <option value="classic">Classic</option>
      </select>
      ${button('detail-zoom','Toggle 100% zoom','search','100%','outline',14)}
      ${button('auto-detail','Auto detail','spark','Auto','outline',14)}
    </div><div class="detail-sliders"></div>`
  const mode=body.querySelector('#detail-mode')
  const zoom=body.querySelector('#detail-zoom')
  const auto=body.querySelector('#auto-detail')
  auto.title='Measure noise in this photo and set noise reduction and sharpening.'
  const area=body.lastElementChild
  const native=()=>$('zoom').value==='100'
  zoom.setAttribute('aria-pressed',native())
  zoom.onclick=()=>ctx.view.setZoom(native()?0:100)
  function render(){
    mode.value=ctx.s.rawDetail?'adaptive':'classic'
    auto.hidden=!ctx.s.rawDetail
    area.replaceChildren()
    const sync=detailSliders(area,ctx,ctx.s.rawDetail)
    auto.onclick=async()=>{
      // Join the final RAF job. Do not overwrite slider changes made while
      // waiting, or apply the result after a switch, reset or undo.
      const s=ctx.s
      const sliders=area.firstElementChild
      const values=()=>[s.rawDetail,s.colorNoise,s.noiseDetail,...detail.map(k=>s[k])].join()
      const initial=values()
      const label=auto.lastChild
      auto.disabled=true
      auto.setAttribute('aria-busy',true)
      label.textContent='Waiting…'
      try {
        const next=await ctx.autoDetail()
        if(!sliders.isConnected||s!==ctx.s||values()!==initial)return
        Object.assign(s,next)
        sync()
        ctx.commit('Auto detail')
      } catch(error) {
        if(sliders.isConnected&&error.name!=='AbortError')ctx.notify('Could not measure the full RAW. Try again.')
      } finally {
        auto.disabled=false
        auto.removeAttribute('aria-busy')
        label.textContent='Auto'
      }
    }
  }
  mode.onchange=()=>{
    ctx.detailMask=false
    ctx.s.rawDetail=mode.value==='adaptive'
    ctx.commit(ctx.s.rawDetail?'Adaptive detail':'Classic detail')
    render()
  }
  render()
}
