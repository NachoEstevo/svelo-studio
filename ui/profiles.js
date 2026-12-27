import {parseCube,encodeCube,cubes,MAX_CUBE_BYTES} from '../engine/cube.js'
import {defaults,light,color} from '../lib/settings.js'
import {$,escape,modal,notify} from './shell.js'
import {button,icon} from './icons.js'
import {slider} from './controls.js'
import {download} from './dialogs.js'
import {presetUsesCube} from './styles.js'

// Scene exposure, WB, camera calibration and tone shaping belong to the
// photograph. A bounded table can only share the display-referred grade.
const sceneLook=['curves','grading','hsl','balance']
function bake(ctx,space) {
  if(!ctx.scene)return ctx.bakeColor(ctx.s,space)
  const s={...ctx.s}
  for(const k of [...light,...color,'calibration'])delete s[k]
  return ctx.bakeColor(s,space)
}

const spaceName=space=>space==='display-p3'?'Display P3':space==='srgb'?'sRGB':'Legacy'
function spacePicker(p3) {
  return `<label>LUT color space<select id="cube-space">
    <option value="srgb">sRGB</option>
    <option value="display-p3" ${p3?'selected':''}>Display P3</option>
  </select></label>`
}

function fileDialog(ctx,name,table,apply) {
  const hint=table
    ?table.space?'Svelo found a '+spaceName(table.space)+' tag. Change it only if the creator specifies another space.'
      :'This file has no Svelo color tag. Choose the space it was made for. Use sRGB for most photo LUTs.'
    :'The file includes a color space comment. Choose the same space when opening it in another editor.'
  modal(table?'Import LUT':'Export .cube',`<form id="cube-form">
    <p>${escape(name)} · ${table?.size??33}³</p>
    ${spacePicker(table?table.space==='display-p3':ctx.workingP3)}
    <p class="hint">${hint}</p>
    <p class="error" role="alert"></p>
    <button class="primary">${table?'Import and apply':'Export .cube'}</button></form>`)
  const form=$('cube-form')
  form.onsubmit=async e=>{
    e.preventDefault()
    const submit=form.querySelector('button')
    submit.disabled=true
    try{
      const space=$('cube-space').value
      if(table){
        const id=await ctx.library.storeCube(name,{...table,space})
        apply(cubes.get(id))
      }else{
        const text=encodeCube(bake(ctx,space),space)
        download(new Blob([text],{type:'application/octet-stream'}),name+'-Svelo-'+spaceName(space).replace(' ','-')+'.cube')
      }
      if(form.isConnected)$('dialog').close()
    }catch(err){form.querySelector('.error').textContent=err.message;submit.disabled=false}
  }
}

function nameDialog(ctx,cube) {
  modal(cube?'Rename LUT':'Save color as LUT',`<form id="cube-form">
    <label>Name<input required id="cube-name" maxlength="90" value="${escape(cube?.name||'')}" placeholder="My color grade" autofocus></label>
    ${cube?'':spacePicker(ctx.workingP3)+'<p class="hint">Saves your current global color as a 33³ LUT in this browser. This does not change your photo.</p>'}
    <p class="error"></p><button class="primary">${cube?'Rename':'Save LUT'}</button></form>`)
  const form=$('cube-form')
  form.onsubmit=async e=>{
    e.preventDefault()
    const name=$('cube-name').value.trim()
    const submit=form.querySelector('button')
    submit.disabled=true
    try{
      if(cube) await ctx.library.renameCube(cube.id,name)
      else {
        const space=$('cube-space').value
        const lut={size:33,data:bake(ctx,space),space,min:[0,0,0],max:[1,1,1],custom:true}
        await ctx.library.storeCube(name,lut)
      }
      if(form.isConnected) $('dialog').close()
      notify(cube?'LUT renamed.':'LUT saved to your library.')
      ctx.refresh()
    }catch(err){form.querySelector('.error').textContent=err.message;submit.disabled=false}
  }
}

function removeDialog(ctx,cube) {
  const used=ctx.library.photos.some(p=>p.data?.history.some(step=>step.settings.lutId===cube.id))||
    ctx.clipboard()?.lutId===cube.id||presetUsesCube(cube.id)
  const message=used?'Existing edits and presets still use this LUT. You can restore it from the archive.':'This removes the LUT from this browser.'
  const action=used?'Archive':'Delete'
  modal(action+' LUT',`<p>${escape(cube.name)}</p><p>${message}</p><button id="confirm-lut" class="danger">${action}</button>`)
  $('confirm-lut').onclick=async()=>{
    try {
      if(used) await ctx.library.archiveCube(cube.id,true)
      else if (!await ctx.library.removeCube(cube.id)) notify('Another edit uses this LUT. It was archived.')
      $('dialog').close()
      ctx.refresh()
    }catch(e){$('dialog').close();notify(e.message)}
  }
}

export function profiles(parent,ctx) {
  const area=document.createElement('div')
  area.className='content profiles'
  parent.append(area)
  const active=cubes.get(ctx.s.lutId)
  const tables=Array.from(cubes.values()).reverse()
  const base=ctx.photo.name.replace(/\.[^.]+$/,'')
  area.innerHTML=`
    <div class="row lut-actions">
      ${button('load-cube','Import a .cube file','plus','Import','outline',16)}
      ${button('create-cube','Save current color as a LUT','save','Save LUT','outline',15)}
    </div>
    <input id="cube-input" type="file" accept=".cube" hidden>
    ${active?`<div class="current-lut row"><strong>${escape(active.name)}</strong>${button('off-cube','Clear applied LUT','x','','',16)}</div><div class="strength"></div>`:''}
    <div class="row lut-heading"><h3>My LUTs</h3><span class="hint">${tables.filter(c=>!c.archived).length}</span></div>
    <div id="lut-list"></div>
    ${tables.some(c=>c.archived)?'<details><summary>Archived LUTs</summary><div id="archived"></div></details>':''}
    <div class="lut-export">
      ${button('save-cube','Export current color as .cube','export','Export .cube','outline',16)}
      <p class="hint">${ctx.scene?'Saves the creative look after RAW development. Use a preset to include linear light, white balance, calibration and saturation.':'Includes global color, unmasked Point Color and monochrome. Local edits, detail and effects stay with the photo.'}</p>
      ${!ctx.scene&&ctx.s.exposure>1?'<p class="hint">Strong exposure boosts can shift dark tones in a 33³ LUT. Save a preset to keep the exact adjustments.</p>':''}
    </div>`
  const apply=cube=>{
    if(cube?.custom) {
      const neutral=defaults()
      ctx.s.points=ctx.s.points.filter(p=>p.mask>=0)
      ctx.s.mono=neutral.mono
      for(const key of ctx.scene?sceneLook:[...light,...color,...sceneLook,'calibration']) ctx.s[key]=neutral[key]
    }
    ctx.s.lutId=cube?.id??''
    ctx.s.lutAmount=100
    ctx.commit(cube?'LUT · '+cube.name:'Clear LUT')
    ctx.refresh()
  }
  const input=$('cube-input')
  const load=$('load-cube')
  load.onclick=()=>input.click()
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file) return
    try{
      load.disabled=true
      if(file.size>MAX_CUBE_BYTES) throw Error('Choose a .cube file up to 32 MB.')
      const table=parseCube(await file.text())
      if(area.isConnected)fileDialog(ctx,file.name,table,cube=>{
        if(area.isConnected)apply(cube)
        else notify('LUT imported.')
      })
    }catch(e){notify(e.message)}
    finally{load.disabled=false;input.value=''}
  }
  $('create-cube').onclick=()=>nameDialog(ctx)
  if(active) {
    $('off-cube').onclick=()=>apply(null)
    slider(area.querySelector('.strength'),ctx,ctx.s,'lutAmount',{name:'LUT intensity',range:[0,100],reset:100})
  }
  $('save-cube').onclick=()=>fileDialog(ctx,base)
  const list=$('lut-list')
  if(!tables.some(c=>!c.archived)) {
    list.innerHTML=`<div class="lut-empty">${icon('cube',30)}<strong>Build a color library</strong>
      <p class="hint">Save this grade or import a 3D .cube file from another editor.</p></div>`
  }
  for(const cube of tables){
    const row=document.createElement('div')
    row.className='lut-item row'
    row.innerHTML=`<button class="apply-lut" aria-pressed="${cube===active}" title="${escape(cube.name)}">
      ${icon(cube===active?'check':'cube',17)}
      <span>${escape(cube.name)}<small>${cube.size}³ · ${spaceName(cube.space)} · ${cube.custom?'Saved':'Imported'}</small></span></button>
      <button title="Rename LUT">${icon('rename',15)}</button><button title="Remove LUT">${icon('trash',15)}</button>`
    const [use,rename,remove]=row.children
    if(cube.archived){
      $('archived').append(row)
      rename.remove();remove.remove()
      use.title='Restore LUT'
      use.querySelector('small').textContent='Restore'
      use.onclick=async()=>{try{await ctx.library.archiveCube(cube.id,false);ctx.refresh()}catch(e){notify(e.message)}}
    }else{
      list.append(row)
      use.onclick=()=>apply(cube===active?null:cube)
      rename.onclick=()=>nameDialog(ctx,cube)
      remove.onclick=()=>removeDialog(ctx,cube)
    }
  }
  if(list.querySelector('button')) list.insertAdjacentHTML('beforeend','<p class="hint">Saved LUTs replace global color. Imported LUTs run after your adjustments.</p>')
}
