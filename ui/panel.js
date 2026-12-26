import {$,modes} from './shell.js'
import {button,icon} from './icons.js'
import {profiles} from './profiles.js'
import {slider} from './controls.js'
import {toneCurve,mixer,grade} from './color.js'
import {stylesPanel,historyPanel} from './styles.js'
import {graph,plot} from './histogram.js'
import {buildGeometry} from './geometry.js'
import {defaults,autoTone,light,color,detail,effects} from '../lib/settings.js'

const sections=[
  ['sun','Luz',light],
  ['color','Color',color],
  ['curves','Curva de tonos',['curves'],toneCurve],
  ['mix','Mezclador de color',['hsl'],mixer],
  ['grade','Gradación de color',['grading','balance'],grade],
  ['cube','Perfiles LUT',['lutId','lutAmount'],profiles],
  ['detail','Detalle',detail],
  ['effects','Efectos',effects],
]
const open=new Set(['sun','color'])

function adjustments(panel,ctx) {
  panel.append(graph(ctx.photo,ctx))
  plot(ctx.bins)
  sections.forEach(([name,label,keys,custom])=>{
    const section=document.createElement('section')
    section.innerHTML=`<div class="section-title">
      <button class="toggle">${icon(name,19)}${label}</button>
      ${name==='color'?button('picker','Balance de blancos · Elegir un gris neutro','picker'):''}
      ${button('reset-'+name,'Restablecer '+label,'reset','','mini',15)}
      ${button('fold-'+name,'Mostrar u ocultar '+label,'down','','fold',16)}
      </div>
      <div class="section-body"></div>`
    const body=section.lastElementChild
    const toggle=section.querySelector('.toggle')
    const update=()=>{
      const visible=open.has(name)
      body.hidden=!visible
      section.classList.toggle('open',visible)
      toggle.setAttribute('aria-expanded',visible)
    }
    toggle.onclick=section.querySelector('.fold').onclick=()=>{
      if(open.has(name)) open.delete(name)
      else open.add(name)
      update()
    }
    section.querySelector('.mini').onclick=()=>{
      const base=defaults()
      keys.forEach(key=>ctx.s[key]=base[key])
      ctx.commit('Restablecer '+label)
      ctx.refresh()
    }
    if(custom) custom(body,ctx)
    else keys.forEach(key=>slider(body,ctx,ctx.s,key))
    panel.append(section)
    update()
  })
  $('picker').onclick=()=>ctx.pick(!ctx.picking)
  $('picker').classList.toggle('active',!!ctx.picking)
  $('auto').onclick=()=>{
    Object.assign(ctx.s,autoTone(ctx.originalBins))
    ctx.commit('Luz automática')
    ctx.refresh()
  }
}

export function buildPanel(ctx,resetScroll=false) {
  const {mode}=ctx
  const panel=$('panel')
  const y=resetScroll?0:panel.scrollTop
  panel.replaceChildren()
  const done=mode==='crop'||mode==='masks'
  $('panel-title').innerHTML=`<h2>${modes[mode]}</h2><div class="flex"></div>
    ${mode==='edit'?button('auto','Luz automática','spark','Auto','outline',15):''}
    ${done?button('done','Listo','check','Listo','primary',16):button('reset','Restablecer todos los ajustes','reset','','',17)}`
  if(done) $('done').onclick=()=>ctx.switchMode('edit')
  else $('reset').onclick=()=>{
    ctx.s=defaults()
    ctx.commit('Restablecer todos los ajustes')
    ctx.refresh()
  }
  if(mode==='edit') adjustments(panel,ctx)
  if(done) buildGeometry(panel,ctx)
  if(mode==='presets') stylesPanel(panel,ctx)
  if(mode==='history') historyPanel(panel,ctx)
  panel.scrollTop=y
}
