import { $, escape, modal, notify } from './shell.js'
import { button } from './icons.js'
import { download } from './dialogs.js'
import { storagePanel, setupBrowserStorage } from './storage.js'
import { styleFrom } from '../lib/settings.js'
import { packProject, readProject, restoreProject } from '../lib/project.js'
import { historyLabel } from '../lib/history.js'
import { profileNeedsFile, profileIds } from '../lib/local-profiles.js'

function storageWarning(status) {
  if (status==='conflict') return 'Another tab changed or removed this photo. Save a separate project before reloading.'
  return (status==='temporary'?'This photo is':'These edits are')+' only in this tab. Save a project before closing.'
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

export async function openFirstProject(ctx,file){
  const dialog=$('dialog')
  if(/\.svelo-compose$/i.test(file.name)){
    modal('Open composition',`
      <p>Choose the original photo to keep with these layers in your library. You can return to it in Develop.</p>
      <input id="compose-base" type="file">`,'project-dialog')
    const input=$('compose-base')
    input.accept=$('files').accept.split(',').filter(t=>!/^\.(svelo|luma)/i.test(t)).join(',')
    input.onchange=async()=>{
      const photo=input.files[0]
      if(!photo)return
      dialog.close()
      const {addPhotos}=await import('./import.js')
      await addPhotos([photo],ctx)
      if(ctx.photo)await ctx.compose(file)
    }
    return
  }
  modal('Open project','<p id="project-check">Checking project…</p><p id="project-error" class="error" role="alert"></p>','project-dialog')
  const status=$('project-check')
  const active=()=>status.isConnected&&dialog.open
  try{
    if(/\.svelo-shoot$/i.test(file.name)){
      const {openShoot}=await import('./project-shoot.js')
      if(active())openShoot(ctx,file,()=>dialog.close())
      return
    }
    const project=await readProject(file)
    if(active())reviewProject(ctx,project)
  }catch(error){
    if(!active())return
    status.hidden=true
    $('project-error').textContent=error.message
  }
}

export function openProject(ctx, file) {
  const {photo,library}=ctx
  const status=library.status(photo)
  const steps=photo.data.history.length
  modal('Projects',`
    <div class="project-preview"><img src="${escape(photo.thumb)}" alt="">
      <div><strong>${escape(photo.name)}</strong><p class="hint">${photo.width} × ${photo.height} px · ${steps} history step${steps===1?'':'s'}</p></div>
    </div>
    ${status?`<p id="project-storage" class="hint storage-alert">${storageWarning(status)}</p>`:''}
    ${status&&status!=='conflict'&&library.canRetry?
      '<button id="storage-retry" class="outline">Retry saving to library</button>':''}
    <div class="project-actions">
      ${button('project-save','Save portable project','save','Save project','primary')}
      ${button('project-sidecar','Save edits without the original','save','Save sidecar','outline')}
    </div>
    <p class="hint">Projects include the original, metadata, rating, Develop history and LUTs. Sidecars need the exact original file.</p>
    ${ctx.compositions?.has(photo.id)?'<p id="project-layers" class="hint storage-alert">Layers need a second file. In Compose, choose Project → Save composition.</p>':''}
    ${profileIds(photo.data).size ? '<p class="hint">Keep the original DCP files with this project. Camera profiles are linked by file hash.</p>' : ''}
    <div class="project-actions">
      ${button('project-open','Choose a Svelo file','folder','Open project, sidecar or shoot','outline')}
      <input id="project-input" type="file" hidden accept=".svelo,.svelo-sidecar,.svelo-shoot,.luma,.luma-sidecar">
    </div>
    <p class="hint">Select two or more photos in the <button id="project-library">library</button> to save a shoot.</p>
    <details id="recovery-point">
      <summary>Local recovery point</summary>
      <p class="hint" id="recovery-date"></p>
      <div class="project-actions" id="recovery-actions" hidden>
        <button id="recovery-save" class="outline">Create point</button>
        <button id="recovery-open" class="outline" hidden>Recover copy</button>
      </div>
    </details>
    ${storagePanel}
    <p class="error" id="project-error" role="alert"></p>`,'project-dialog')
  const refreshSpace=setupBrowserStorage(library.canRetry)
  const error=$('project-error'), input=$('project-input')
  const lock=async (task,control,message)=>{
    const previous=control.innerHTML
    error.textContent=''
    control.textContent=message
    const controls=document.querySelectorAll('.project-dialog button:not(#close,#storage-persist)')
    controls.forEach(b=>b.disabled=true)
    try {return await task()}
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
      download(blob,photo.name.replace(/\.[^.]+$/,'')+(sidecar?'.svelo-sidecar':'.svelo'))
      $('dialog').close()
    },control,'Preparing…')
  }
  function read(source) {
    return lock(async()=>{
      if (/\.svelo-shoot$/i.test(source.name)) {
        const {openShoot}=await import('./project-shoot.js')
        if (input.isConnected&&$('dialog').open) openShoot(ctx,source,()=>openProject(ctx))
        return
      }
      const project=await readProject(source)
      if (input.isConnected && $('dialog').open) reviewProject(ctx,project)
    },$('project-open'),'Checking project…')
  }
  $('project-save').onclick=()=>save(false)
  $('project-sidecar').onclick=()=>save(true)
  const retry=$('storage-retry')
  if (retry) retry.onclick=()=>lock(async()=>{
    if (!await library.retry(photo)) throw Error('Free some browser storage and try again, or save a project.')
    if (retry.isConnected&&$('dialog').open) openProject(ctx)
    notify('Photo and edits saved to the library.')
  },retry,'Saving…')
  $('project-open').onclick=()=>input.click()
  $('project-library').onclick=()=>$('library').click()
  input.onchange=()=>{if (input.files[0]) read(input.files[0]); input.value=''}
  setupRecovery(ctx,lock,refreshSpace)
  if (file) read(file)
}

function setupRecovery(ctx,lock,refreshSpace) {
  const {photo,library}=ctx
  const details=$('recovery-point'),date=$('recovery-date'),actions=$('recovery-actions')
  const save=$('recovery-save'),open=$('recovery-open')
  let checkpoint
  function display(value) {
    checkpoint=value
    date.textContent=(value?'Saved '+new Date(value.date).toLocaleString('en')+'. ':'')+
      (ctx.compositions?.has(photo.id)?'Recovery covers Develop edits only. Save layers separately in Compose. ':'')+
      'Removing the photo or clearing site data deletes this local copy.'
    save.textContent=value?'Replace point':'Create point'
    open.hidden=!value
    actions.hidden=false
  }
  details.ontoggle=async()=>{
    if (!details.open || !actions.hidden) return
    try {display(await library.recovery(photo.id))}
    catch (e) {date.textContent=e.message}
  }
  save.onclick=()=>lock(async()=>{
    const sidecar=await packProject(photo,await library.original(photo.id),true)
    if (!save.isConnected || !$('dialog').open) return
    const saved=await library.recovery(photo.id,sidecar)
    if (save.isConnected) refreshSpace()
    return saved
  },save,'Saving…').then(saved=>{if (saved && save.isConnected) display(saved)})
  open.onclick=()=>lock(async()=>{
    const project=await readProject(checkpoint.blob)
    project.original=await library.original(photo.id)
    if (open.isConnected && $('dialog').open) reviewProject(ctx,project)
  },open,'Checking…')
}

function reviewProject(ctx,project) {
  const {source,data,original,tables,profiles}=project
  const missing=profiles.filter(({id})=>profileNeedsFile(data,id))
  const looks=projectLooks(data)
  modal(original?'Open project':'Open sidecar',`
    <p><strong>${escape(source.name)}</strong><br>${source.width} × ${source.height} px · ${data.history.length} history steps · ${tables.length} LUTs</p>
    <p class="hint">Opens a separate copy in your library. Existing photos keep their edits.</p>
    <div id="project-pair">
      ${original?'':`<label>Choose the matching original
        <input type="file" id="project-source"></label>`}
      ${missing.length?'<p class="hint">Relink the exact DCP files used in the edit history.</p>':''}
      ${missing.map(({name,id},i)=>`<label>${escape(name)} · ${id.slice(0,8)}
        <input type="file" accept=".dcp" id="project-profile-${i}"></label>`).join('')}
    </div>
    ${looks.length?`<label class="project-looks"><input type="checkbox" id="project-looks">Add used presets to my presets (${looks.length})</label>`:''}
    <p class="error" id="project-error" role="alert"></p>
    <button id="project-restore" class="primary">Open copy</button>`,'project-dialog')
  const restore=$('project-restore'), dialog=$('dialog')
  const sourceInput=$('project-source')
  const inputs=[...dialog.querySelectorAll('#project-pair input')]
  const ready=()=>{restore.disabled=inputs.some(el=>!el.files[0])}
  inputs.forEach(el=>el.onchange=ready)
  ready()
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
      const files=new Map(missing.map(({id},i)=>[id,$('project-profile-'+i).files[0]]))
      const photo=await restoreProject(ctx.library,project,original||sourceInput.files[0],files)
      dialog.close()
      await ctx.select(photo)
      ctx.gallery()
      if (copyLooks) {
        const {restorePresets}=await import('./styles.js')
        restorePresets(addLooks(projectLooks(photo.data)),ctx)
      }
      if (ctx.library.status(photo)==='temporary') notify('Project opened in memory. Keep your project file.',5000)
      else notify('Project saved to the library.')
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

// Only bundled examples may open from a link. The standard project review
// still asks the photographer to open a copy before changing the library.
export async function openExample(ctx,key) {
  const {photos}=await import('../lib/examples/photos.js')
  const example=photos.find(item=>item.key===key)
  if(!example||$('dialog').open)return
  modal(example.name,'<p id="example-status" role="status">Preparing an editable copy…</p>')
  const status=$('example-status')
  const active=()=>status.isConnected&&$('dialog').open
  try{
    const {renderExample}=await import('../lib/examples/recipes.js')
    if(!active())return
    const {project}=await renderExample(example,false)
    const parsed=await readProject(project)
    if(active())reviewProject(ctx,parsed)
  }catch(error){
    if(active())status.textContent=error.message
  }
}
