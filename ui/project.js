import { $, escape, modal, notify } from './shell.js'
import { button } from './icons.js'
import { download } from './dialogs.js'
import { styleFrom } from '../lib/settings.js'
import { packProject, readProject, restoreProject } from '../lib/project.js'
import { historyLabel } from '../lib/history.js'

async function storage(library) {
  const el=$('project-storage')
  if (!library.persistent) {
    el.textContent='Storage is limited. Save a project before closing this tab.'
    return
  }
  try {
    const {usage,quota}=await navigator.storage.estimate()
    const format=n=>n>=2**30?(n/2**30).toFixed(1)+' GiB':Math.ceil(n/2**20)+' MiB'
    if (Number.isFinite(usage) && quota) el.textContent='Browser storage · '+format(usage)+' of '+format(quota)+' used'
  } catch { /* Some private browsing modes withhold quota estimates. */ }
}

// Keep preset snapshots from this photo's own history. Never include unrelated
// library presets or overwrite existing presets when restoring to another device.
function projectLooks(data) {
  const looks=new Map()
  for (const {label,settings} of data.history) {
    const name=historyLabel(label)
    if (name.startsWith('Preset · ')) looks.set(name.slice(9), styleFrom(settings))
  }
  return [...looks]
}

function addLooks(looks) {
  let current=[]
  try {current=JSON.parse(localStorage.getItem('luma-styles')||'[]')} catch {}
  const names=new Set(current.map(([n])=>n.toLowerCase()))
  const additions=[]
  for (const [name,settings] of looks) {
    let title=name+' · Project'
    for (let i=2; names.has(title.toLowerCase()); i++) title=name+' · Project '+i
    names.add(title.toLowerCase())
    additions.push([title,settings])
  }
  return additions
}

export function openProject(ctx, file) {
  const {photo,library}=ctx
  modal('Projects',`
    <div class="project-preview"><img src="${escape(photo.thumb)}" alt="">
      <div><strong>${escape(photo.name)}</strong><p class="hint">${photo.width} × ${photo.height} px · ${photo.data.history.length} history steps</p></div>
    </div>
    <div class="project-actions">
      ${button('project-save','Save portable project','save','Save project','primary')}
      ${button('project-sidecar','Save edits without the original','save','Save sidecar','outline')}
    </div>
    <p class="hint">A project includes the original with its metadata, rating, history and LUTs. A sidecar keeps the edits and LUTs and needs the exact original file.</p>
    <div class="project-actions">
      ${button('project-open','Choose a Luma file','folder','Open project or sidecar','outline')}
      <input id="project-input" type="file" hidden accept=".luma,.luma-sidecar">
    </div>
    <p id="project-storage" class="hint">Library stored in this browser</p>
    <p class="error" id="project-error" role="alert"></p>`,'project-dialog')
  storage(library)
  const error=$('project-error'), input=$('project-input')
  const lock=async (task,control,message)=>{
    const previous=control.innerHTML
    error.textContent=''
    control.textContent=message
    const controls=document.querySelectorAll('.project-dialog button:not(#close)')
    controls.forEach(b=>b.disabled=true)
    try {await task()}
    catch (e) {error.textContent=e.message}
    finally {
      control.innerHTML=previous
      controls.forEach(b=>b.disabled=false)
    }
  }
  function save(sidecar) {
    const control=$(sidecar?'project-sidecar':'project-save')
    return lock(async()=>{
      const original=await library.original(photo.id)
      const blob=await packProject(photo,original,sidecar)
      if (!control.isConnected || !$('dialog').open) return
      download(blob,photo.name.replace(/\.[^.]+$/,'')+(sidecar?'.luma-sidecar':'.luma'))
      $('dialog').close()
    },control,'Preparing…')
  }
  function read(source) {
    return lock(async()=>{
      const project=await readProject(source)
      if (input.isConnected && $('dialog').open) reviewProject(ctx,project)
    },$('project-open'),'Checking project…')
  }
  $('project-save').onclick=()=>save(false)
  $('project-sidecar').onclick=()=>save(true)
  $('project-open').onclick=()=>input.click()
  input.onchange=()=>{if (input.files[0]) read(input.files[0]); input.value=''}
  if (file) read(file)
}

function reviewProject(ctx,project) {
  const {source,data,original,tables}=project
  const looks=projectLooks(data)
  modal(original?'Open project':'Open sidecar',`
    <p><strong>${escape(source.name)}</strong><br>${source.width} × ${source.height} px · ${data.history.length} history steps · ${tables.length} LUTs</p>
    <p class="hint">Opens a separate copy in your library. Existing photos keep their edits.</p>
    ${original?'':`<label id="project-pair">Choose the matching original
      <input type="file" id="project-source"></label>`}
    ${looks.length?`<label class="project-looks"><input type="checkbox" id="project-looks">Add used presets to my presets (${looks.length})</label>`:''}
    <p class="error" id="project-error" role="alert"></p>
    <button id="project-restore" class="primary">Open copy</button>`,'project-dialog')
  const restore=$('project-restore'), dialog=$('dialog')
  const sourceInput=$('project-source')
  if (!original) {
    restore.disabled=true
    sourceInput.onchange=()=>{restore.disabled=!sourceInput.files[0]}
  }
  restore.onclick=async()=>{
    const copyLooks=$('project-looks')?.checked
    const controls=dialog.querySelectorAll('button,input')
    controls.forEach(b=>b.disabled=true)
    dialog.oncancel=e=>e.preventDefault()
    const dismiss=dialog.onclick
    dialog.onclick=null
    restore.textContent='Restoring…'
    $('project-error').textContent=''
    try {
      const photo=await restoreProject(ctx.library,project,original||sourceInput.files[0])
      dialog.close()
      await ctx.select(photo)
      ctx.gallery()
      if (copyLooks) {
        const {restorePresets}=await import('./styles.js')
        restorePresets(addLooks(projectLooks(photo.data)),ctx)
      }
      if (!ctx.library.persistent) notify('Project opened in memory. Keep your project file.',5000)
    } catch (e) {
      if (dialog.open) $('project-error').textContent=e.message
      else notify(e.message)
    } finally {
      if (restore.isConnected) {
        dialog.oncancel=null
        dialog.onclick=dismiss
        controls.forEach(b=>b.disabled=false)
        restore.textContent='Open copy'
      }
    }
  }
}
