import {whiteBalance} from './camera.js'
import {colorMatchControl} from './color-match.js'
import {rawPanel} from './raw.js'
import {detailPanel} from './detail.js'
import {opticsPanel} from './optics.js'
import {pointPanel} from './points.js'
import {$,modes} from './shell.js'
import {button,icon} from './icons.js'
import {slider} from './controls.js'
import {profiles} from './profiles.js'
import {toneCurve,mixer,grade,calibration} from './color.js'
import {stylesPanel,historyPanel} from './styles.js'
import {setupInspector} from './inspector.js'
import {graph,plot} from './histogram.js'
import {buildGeometry} from './geometry.js'
import {defaults,autoTone,light,color,detail,effects} from '../lib/settings.js'

export const sections=[
  ['sun','Light',light],
  ['color','Color',color],
  ['curves','Tone curve',['curves'],toneCurve],
  ['mix','Color mixer',['hsl'],mixer],
  ['grade','Color grading',['grading','balance'],grade],
  ['detail','Detail',[...detail,'colorNoise','noiseDetail','noiseScale','protectSkin','skinRefine','signalDetail','aiDenoise'],detailPanel],
  ['effects','Effects',[...effects,'grainSize','roughness'],effectsPanel],
  ['mono','Monochrome',['mono'],monochrome],
  ['optics','Optics & repair',['optics','heals'],opticsPanel],
  ['edit','Calibration',['calibration'],calibration],
]
const open=new Set(['sun','color'])

function monochrome(body,ctx) {
  const mono=ctx.s.mono
  body.innerHTML='<label class="row">Black & white<input id="mono-enabled" type="checkbox"></label><div class="mono-controls"></div>'
  const enabled=$('mono-enabled')
  enabled.checked=mono.enabled
  const area=body.lastChild
  area.hidden=!mono.enabled
  enabled.onchange=()=>{
    area.hidden=!(mono.enabled=enabled.checked)
    ctx.commit('Monochrome')
  }
  for(const key of ['red','green','blue']){
    slider(area,ctx,mono,key,{name:key[0].toUpperCase()+key.slice(1),label:'Monochrome · '+key,
      range:[0,100],reset:defaults().mono[key],track:'linear-gradient(90deg,#555,'+key+')'})
  }
  area.insertAdjacentHTML('beforeend','<p class="hint">Channel weights are normalized to preserve neutral grays.</p>')
}

function effectsPanel(body,ctx) {
  for(const key of effects)slider(body,ctx,ctx.s,key)
  const controls=document.createElement('div')
  body.append(controls)
  slider(controls,ctx,ctx.s,'grainSize',{name:'Grain size',range:[1,6,.1],reset:1})
  slider(controls,ctx,ctx.s,'roughness',{name:'Roughness',range:[0,100],reset:50})
  const sync=()=>{controls.hidden=!ctx.s.grain}
  for(const event of ['input','focusout','dblclick'])body.addEventListener(event,sync)
  sync()
}

function adjustments(panel,ctx) {
  panel.append(graph(ctx.photo,ctx))
  plot(ctx.bins)
  rawPanel(panel,ctx)
  sections.forEach(([name,label,keys,custom])=>{
    const section=document.createElement('section')
    section.innerHTML=`<div class="section-title">
      <button class="toggle">${icon(name,18)}${label}</button>
      ${name==='color'?button('picker','White balance · Pick a neutral gray','picker'):''}
      ${button('reset-'+name,'Reset '+label.toLowerCase(),'reset','','mini',15)}
      ${button('fold-'+name,'Toggle '+label.toLowerCase(),'down','','fold',16)}
      </div>
      <div class="section-body"></div>`
    const body=section.lastElementChild
    const toggle=section.querySelector('.toggle')
    const update=()=>{
      const visible=open.has(name)
      body.hidden=!visible
      section.classList.toggle('open',visible)
      toggle.setAttribute('aria-expanded',visible)
      if(!visible||body.childElementCount) return
      if(custom) custom(body,ctx)
      else if(name==='color'&&ctx.scene&&whiteBalance(body,ctx)){
        for(const key of ['vibrance','saturation'])slider(body,ctx,ctx.s,key)
      }
      else keys.forEach(key=>slider(body,ctx,ctx.s,key))
      if(name==='color')colorMatchControl(body,ctx)
    }
    toggle.onclick=section.querySelector('.fold').onclick=()=>{
      if(open.has(name)) open.delete(name)
      else open.add(name)
      if(name==='detail'&&!open.has(name)&&ctx.detailMask){
        ctx.detailMask=false
        $('detail-mask')?.setAttribute('aria-pressed',false)
        ctx.draw()
      }
      if(name==='optics'&&!open.has(name)&&ctx.opticTool){ctx.opticTool=null;ctx.refresh();return}
      update()
      if(open.has(name)){
        const top=section.getBoundingClientRect().top-panel.getBoundingClientRect().top
        const overflow=top+section.offsetHeight-panel.clientHeight
        if(overflow>0) panel.scrollTop+=Math.max(0,Math.min(overflow,top))
      }
    }
    section.querySelector('.mini').onclick=()=>{
      const base=defaults()
      keys.forEach(key=>ctx.s[key]=base[key])
      if(name==='color')ctx.s.kelvin=ctx.s.wbTint=0
      if(name==='detail'&&ctx.scene)ctx.s.rawDetail=!!ctx.photo.data.history[0].settings.rawDetail
      ctx.commit('Reset '+label.toLowerCase())
      ctx.refresh()
    }
    panel.append(section)
    update()
  })
  $('picker').onclick=()=>ctx.pick(!ctx.picking)
  $('picker').classList.toggle('active',!!ctx.picking)
  $('auto').onclick=()=>{
    const reading=ctx.meter()
    if(reading)ctx.s.exposure=reading.exposure
    else Object.assign(ctx.s,autoTone(ctx.originalBins))
    ctx.commit('Auto light')
    ctx.refresh()
  }
}

export function buildPanel(ctx,resetScroll=false) {
  ctx.detailMask=false
  const {mode}=ctx
  const panel=$('panel')
  const y=resetScroll?0:panel.scrollTop
  panel.replaceChildren()
  const done=['point','crop','masks','retouch'].includes(mode)
  $('panel-title').innerHTML=`<h2>${modes[mode]}</h2><div class="flex"></div>
    ${mode==='edit'?button('inspect','Inspect color (I or Shift-click)','target','', '',18)+
      button('open-retouch','Retouch · Patch, Heal and Clone (Q)','repair','Retouch','outline',15)+button('auto','Auto light','meter','Auto','outline',15):''}
    ${done?button('done','Done','check','Done','primary',16):button('reset','Reset all edits','reset','','',17)}`
  if(mode==='edit')$('open-retouch').onclick=()=>$('retouch').click()
  setupInspector(ctx)
  if(done) $('done').onclick=()=>$('edit').click()
  else $('reset').onclick=()=>{
    const original=ctx.photo.data.history[0].settings
    ctx.s=defaults()
    ctx.s.rawDetail=!!original.rawDetail
    ctx.s.cameraProfile=original.cameraProfile||''
    ctx.s.hueSatMap=!!original.hueSatMap
    ctx.s.profileLook=!!original.profileLook
    ctx.s.profileTone=!!original.profileTone
    ctx.s.profileExposure=!!original.profileExposure
    ctx.commit('Reset all edits')
    ctx.refresh()
  }
  if(mode==='edit') adjustments(panel,ctx)
  if(mode==='retouch') opticsPanel(panel,ctx)
  else if(mode==='point') pointPanel(panel,ctx)
  else if(done) buildGeometry(panel,ctx)
  if(mode==='presets') stylesPanel(panel,ctx)
  if(mode==='cube') profiles(panel,ctx)
  if(mode==='history') historyPanel(panel,ctx)
  panel.scrollTop=y
}
