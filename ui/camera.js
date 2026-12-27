import {cameraProfiles,activeProfile} from '../lib/local-profiles.js'
import {cameraMatches} from '../lib/camera-profile.js'
import {slider} from './controls.js'
import {icon} from './icons.js'
import {$,clamp,notify} from './shell.js'

const presets=[
  ['As shot',0,0],['Tungsten',2856,0],['Studio',3200,0],
  ['Daylight',5500,16],['Flash',6000,16],['Cloudy',6500,16],['Shade',7500,16],
]

export function showIlluminants(ctx) {
  const scale=$('illuminants')
  if(!scale&&!$('wb-limit'))return
  const plan=ctx.engine.cameraPlan(ctx.scene,ctx.s)
  if(!plan)return
  const warning=$('wb-limit')
  if(warning){
    warning.hidden=!plan.limited
    if(plan.limited)warning.textContent='Camera limit · '+Math.round(plan.kelvin)+' K at tint '+plan.wbTint.toFixed(1)
  }
  if(!scale)return
  const amount=Math.round(plan.weight*100)
  scale.style.setProperty('--balance',amount+'%')
  $('illuminant-a').textContent=(100-amount)+'%'
  $('illuminant-b').textContent=amount+'%'
}

function profileMap(parent,ctx,profile) {
  const map=profile.hueSatMap
  if(!map){
    if(!profile.hueSatWarning&&(profile.lookTable||profile.toneCurve||profile.exposureOffset))return
    const hint=document.createElement('p')
    hint.className='hint'
    hint.textContent=profile.hueSatWarning || (Object.hasOwn(profile,'hueSatMap')
      ? 'Matrices only. This profile has no HueSatMap.'
      : 'Reimport this DCP to check for a color map and rendering options.')
    parent.append(hint)
    return
  }
  const [h,s,v]=map.dims
  const shape=v===1?h+'×'+s:h+'×'+s+'×'+v
  const encoding=v===1?'':map.encoding?' · sRGB':' · Linear'
  const count=map.tables.length===2?'2 maps':'1 map'
  parent.insertAdjacentHTML('beforeend',`<label class="row profile-map">
    HueSatMap <small aria-hidden="true">${shape} · ${count}${encoding}</small>
    <input type="checkbox" id="hue-sat-map" aria-describedby="profile-map-hint">
  </label><p class="hint" id="profile-map-hint">Adjusts hue, saturation and brightness.</p>`)
  const toggle=$('hue-sat-map')
  toggle.checked=!!ctx.s.hueSatMap
  toggle.onchange=()=>{
    ctx.s.hueSatMap=toggle.checked
    ctx.commit(toggle.checked?'HueSatMap · On':'HueSatMap · Off')
  }
}

function profileRendering(parent,ctx,profile) {
  const {lookTable,toneCurve,exposureOffset:ev}=profile
  const options=[]
  if(ev)options.push(['profileExposure','profile-exposure','Exposure offset',
    (ev>0?'+':'')+Number(ev.toFixed(3))+' EV','Adds the profile offset before your exposure adjustment.'])
  if(lookTable?.tables[0].some((v,i)=>v!==(i%3===0?0:1))) {
    const [h,s,v]=lookTable.dims
    const shape=v===1?h+'×'+s:h+'×'+s+'×'+v
    options.push(['profileLook','profile-look','Color look',shape+(lookTable.encoding?' · sRGB':' · Linear'),
      'Applies the profile colors after exposure.'])
  }
  if(toneCurve?.some((v,i)=>i%2&&v!==toneCurve[i-1]))options.push([
    'profileTone','profile-tone','Tone curve',toneCurve.length/2+' points',
    'Uses the profile contrast curve before the Light controls.'])
  const legacy=Object.hasOwn(profile,'hueSatMap')&&!Object.hasOwn(profile,'lookTable')
  if(profile.lookWarning||legacy) {
    const hint=document.createElement('p')
    hint.className='hint'
    hint.textContent=profile.lookWarning||'Reimport this DCP to check for rendering options.'
    parent.append(hint)
  }
  if(!options.length)return
  let update=()=>{}
  if(options.length>1) {
    const details=document.createElement('details')
    details.className='profile-rendering'
    details.innerHTML='<summary>Profile rendering <small></small>'+icon('down',14)+'</summary>'
    update=()=>{
      const active=options.filter(([key])=>ctx.s[key]).length
      details.querySelector('small').textContent=active?active+' of '+options.length:'Off'
    }
    update()
    details.open=options.some(([key])=>ctx.s[key])
    parent.append(details)
    parent=details
  }
  for(const [key,id,name,value,hint] of options) {
    parent.insertAdjacentHTML('beforeend',`<label class="row profile-map" title="${hint}">
      ${name}<small aria-hidden="true">${value}</small><input type="checkbox" id="${id}" aria-label="${name} · ${value}">
    </label>`)
    const toggle=$(id)
    toggle.checked=!!ctx.s[key]
    toggle.onchange=()=>{
      ctx.s[key]=toggle.checked
      update()
      ctx.commit('Profile '+name.toLowerCase()+(toggle.checked?' · On':' · Off'))
    }
  }
}

export function cameraPanel(parent,ctx) {
  const {scene,photo,s}=ctx
  if(scene.whiteBalanceSource!=='camera'||!scene.model)return
  const profile=activeProfile(scene,s)
  parent.insertAdjacentHTML('afterbegin',`<div class="camera-profile">
    <div class="row"><label for="camera-profile">Camera profile</label><span id="camera-mode"></span></div>
    <div class="row camera-select"><select id="camera-profile"></select>
      <button id="load-dcp" class="outline" title="Import a dual-illuminant .dcp for this camera" aria-label="Import camera profile">${icon('import',14)} DCP</button>
      <input hidden type="file" id="dcp-file" accept=".dcp">
    </div></div>`)
  const select=$('camera-profile'),file=$('dcp-file')
  select.add(new Option('Camera default',''))
  if(scene.embeddedProfile)select.add(new Option('Embedded · '+scene.embeddedProfile.name,'embedded'))
  for(const [id,p] of cameraProfiles)if(cameraMatches(p,scene.model))select.add(new Option(p.name,id))
  select.value=s.cameraProfile
  select.title=scene.model+' · '+(profile?.name||'Camera default')
  $('camera-mode').textContent=profile?'Dual illuminant':''
  if(profile){
    const [a,b]=profile.temperatures
    select.parentNode.insertAdjacentHTML('afterend',`<div id="illuminants" title="Calibration weights at the current white balance">
      <span>${a} K <b id="illuminant-a"></b></span><i></i><span><b id="illuminant-b"></b> ${b} K</span>
    </div>`)
    showIlluminants(ctx)
    const panel=select.closest('.camera-profile')
    profileMap(panel,ctx,profile)
    profileRendering(panel,ctx,profile)
  }
  function apply(id){
    if(photo!==ctx.photo||s!==ctx.s)return
    const next={...s,cameraProfile:id}
    if(id&&!ctx.engine.cameraPlan(ctx.scene,next)){
      select.value=s.cameraProfile
      return notify('This profile cannot resolve the current white balance.',5000)
    }
    if(id!==s.cameraProfile) {
      s.cameraProfile=id
      s.hueSatMap=!!activeProfile(ctx.scene,s)?.hueSatMap
      s.profileLook=s.profileTone=s.profileExposure=false
    }
    ctx.commit('Camera profile')
    ctx.refresh()
  }
  select.onchange=()=>apply(select.value)
  $('load-dcp').onclick=()=>file.click()
  file.onchange=async()=>{
    if(!file.files.length)return
    try {apply(await ctx.library.addProfile(file.files[0],scene.model))}
    catch(error){notify(error.message,5500)}
    finally {file.value=''}
  }
}

// Keep the original camera multipliers until the first explicit edit. A
// rounded Kelvin readout is an estimate and cannot replace those multipliers.
export function whiteBalance(body,ctx) {
  const {s,scene}=ctx
  const shot=ctx.engine.cameraPlan(scene,{cameraProfile:s.cameraProfile})
  if(!shot)return false
  const k=clamp(Math.round(shot.kelvin),2000,25000)
  const t=clamp(Math.round(shot.wbTint*10)/10,-150,150)
  const values={kelvin:s.kelvin||k,wbTint:s.kelvin?s.wbTint:t}
  body.insertAdjacentHTML('beforeend',`<label class="row camera-select wb-mode">White balance
    <select id="wb-mode" aria-label="White balance preset"></select></label>`)
  const menu=$('wb-mode')
  for(const [name,temp] of presets)menu.add(new Option(name+(temp?' · '+temp+' K':''),String(temp)))
  menu.add(new Option('Custom','custom'))
  menu.title='As shot uses recorded camera gains. Temperature and tint are estimates.'
  const sync=()=>{
    menu.value=!s.kelvin?'0':presets.some(([,v,t])=>v===s.kelvin&&t===s.wbTint)?String(s.kelvin):'custom'
    showIlluminants(ctx)
  }
  menu.onchange=()=>{
    const [,kelvin,wbTint]=presets.find(([,v])=>v===+menu.value)??['Custom',values.kelvin,values.wbTint]
    Object.assign(s,{kelvin,wbTint})
    if(!kelvin)s.temperature=s.tint=0
    ctx.commit('White balance')
    ctx.refresh()
  }
  const edit=()=>{
    const same=values.kelvin===k&&values.wbTint===t
    s.kelvin=same?0:values.kelvin
    s.wbTint=same?0:values.wbTint
    sync()
  }
  slider(body,ctx,values,'kelvin',{name:'Temperature · K',range:[2000,25000],reset:k,onInput:edit,log:true})
  slider(body,ctx,values,'wbTint',{name:'Tint',range:[-150,150,.1],reset:t,onInput:edit})
  body.insertAdjacentHTML('beforeend','<p id="wb-limit" class="hint" hidden></p>')
  const extra=document.createElement('details')
  extra.className='relative-wb'
  extra.open=!!(s.temperature||s.tint)
  extra.innerHTML='<summary>Creative shifts</summary>'
  slider(extra,ctx,s,'temperature',{name:'Warmth'})
  slider(extra,ctx,s,'tint',{name:'Tint shift'})
  body.append(extra)
  sync()
  return true
}
