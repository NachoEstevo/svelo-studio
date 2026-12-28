import {$,escape,notify,modal} from './shell.js'
import {icon} from './icons.js'
import {download} from './dialogs.js'
import {packShoot,readShoot} from '../lib/shoot.js'
import {shootLinks,matchFiles,matchLibrary,restoreShoot} from '../lib/shoot-links.js'

const count=(n,noun)=>n+' '+noun+(n===1?'':'s')

export function saveShoot(ctx,photos) {
  const dialog=$('library-confirm')
  const layered=photos.filter(photo=>ctx.compositions?.has(photo.id)).length
  dialog.innerHTML=`<h2 id="sync-heading">Save shoot</h2>
    <p>${count(photos.length,'photo')} · Ratings, Develop history, masks and shared LUTs.</p>
    <label>File name<input type="text" id="shoot-name" maxlength="100" value="Svelo shoot"></label>
    <p class="hint">Keep the original photos and DCP files with this shoot.</p>
    ${layered?`<p id="shoot-layers" class="hint"><strong>${count(layered,'photo')} ${layered===1?'has':'have'} layers.</strong> Save each composition separately in Compose → Project → Save composition.</p>`:''}
    <progress id="shoot-progress" value="0" max="${photos.length}" hidden></progress>
    <p id="shoot-error" class="error" role="alert"></p>
    <div class="row"><button id="shoot-cancel" class="outline">Cancel</button>
      <button id="shoot-save" class="primary">Save shoot</button></div>`
  const start=$('shoot-save'),input=$('shoot-name'),error=$('shoot-error'),progress=$('shoot-progress')
  const controller=new AbortController()
  dialog.oncancel=null
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  $('shoot-cancel').onclick=()=>dialog.close()
  start.onclick=async()=>{
    const name=input.value.replace(/\.svelo-shoot$/i,'').replace(/[\\/:*?"<>|]/g,'-').trim().replace(/^[.]+|[. ]+$/g,'')
    if (!name) {
      error.textContent='Enter a file name.'
      input.focus()
      return
    }
    input.disabled=start.disabled=true
    error.textContent=''
    start.textContent='Preparing…'
    progress.hidden=false
    const onProgress=n=>{
      progress.value=n
      start.textContent=`Saving ${n} / ${photos.length}`
    }
    try {
      const blob=await packShoot(ctx.library,photos,{signal:controller.signal,onProgress})
      if (!dialog.open||!start.isConnected||controller.signal.aborted) return
      download(blob,name+'.svelo-shoot')
      dialog.close()
      notify('Shoot prepared. Keep your originals with the file.')
    } catch (err) {
      if (controller.signal.aborted) return
      start.disabled=input.disabled=false
      start.textContent='Try again'
      progress.hidden=true
      error.textContent=err.message
    }
  }
  dialog.showModal()
  input.select()
}

function row(name,hint,state) {
  return `<li><div><strong>${escape(name)}</strong><small>${escape(hint)}</small></div>
    <span class="${state==='Missing'?'storage-alert':''}">${state}</span></li>`
}

export function openShoot(ctx,file,back) {
  modal('Open shoot',`<div id="shoot-panel">
    <strong id="shoot-title">${escape(file.name)}</strong>
    <p id="shoot-summary" class="hint"></p>
    <ul id="shoot-list" hidden></ul>
    <p id="shoot-state" aria-live="polite"></p>
    <progress id="shoot-progress" hidden></progress>
    <div class="project-actions" id="shoot-link" hidden>
      <input id="shoot-files" type="file" multiple hidden>
      <input id="shoot-directory" type="file" webkitdirectory multiple hidden>
      <button id="shoot-choose" class="outline">${icon('folder',16)}Choose files</button>
      <button id="shoot-folder" class="outline">Choose folder</button>
    </div>
    <p id="shoot-error" class="error" role="alert"></p>
    <div class="project-actions">
      <button id="shoot-back" class="outline">Back</button>
      <button id="shoot-restore" class="primary" disabled>Open copies</button>
    </div>
  </div>`,'project-dialog')
  const dialog=$('dialog'),list=$('shoot-list'),summary=$('shoot-summary'),progress=$('shoot-progress')
  const cancel=$('shoot-back'),restore=$('shoot-restore'),error=$('shoot-error'),state=$('shoot-state')
  const files=$('shoot-files'),directory=$('shoot-directory'),link=$('shoot-link')
  const links=shootLinks()
  let shoot,controller,committing=false
  const live=()=>list.isConnected&&dialog.open
  function review() {
    if (!shoot||!live()) return
    const names=new Set(),duplicates=new Set()
    for (const {source} of shoot.projects) {
      if (names.has(source.name)) duplicates.add(source.name)
      names.add(source.name)
    }
    const photos=shoot.projects.map(({source,rating,data})=>{
      const match=links.originals.get(source.hash)
      const suffix=duplicates.has(source.name)?' · '+source.hash.slice(0,8):''
      const info=`${source.width} × ${source.height} · ${count(data.history.length,'step')}${rating?' · ★ '+rating:''}${suffix}`
      return row(source.name,info,!match?'Missing':match.id?'Library':'Matched')
    })
    const profiles=Array.from(shoot.profiles,([id,name])=>row(name,'Camera profile · '+id.slice(0,8),
      links.profiles.has(id)?'Matched':'Missing'))
    const total=photos.length
    const missing=shoot.sources.size+shoot.profiles.size-links.originals.size-links.profiles.size
    summary.textContent=count(total,'photo')+' · '+count(shoot.sources.size,'original')+
      (profiles.length?' · '+count(profiles.length,'DCP'):'')
    list.innerHTML=photos.join('')+profiles.join('')
    list.hidden=false
    link.hidden=!missing
    restore.disabled=!!missing
    restore.textContent=total===1?'Open copy':'Open '+total+' copies'
    state.textContent=missing?count(missing,'file')+' missing. Choose the originals or DCP files. Renamed files work too.':
      'All files matched. Each photo will open as a separate copy in your library.'
  }
  function report(message,n,total) {
    if (!live()) return
    state.textContent=message
    if (total) {
      progress.max=total
      progress.value=n
    } else progress.removeAttribute('value')
  }
  async function run(message,fn) {
    if (controller||!live()) return
    controller=new AbortController()
    error.textContent=''
    cancel.textContent='Stop'
    progress.hidden=false
    restore.disabled=true
    link.hidden=true
    report(message)
    try {
      await fn(controller.signal)
    } catch (err) {
      error.textContent=controller.signal.aborted?'Stopped. No photos were added.':err.message
    } finally {
      controller=null
      committing=false
      if (live()) {
        $('close').disabled=cancel.disabled=false
        cancel.textContent='Back'
        progress.hidden=true
        state.textContent=''
        review()
      }
    }
  }
  const dismiss=dialog.onclick
  dialog.onclick=e=>{if (!committing) dismiss(e)}
  dialog.oncancel=e=>{if (committing) e.preventDefault()}
  dialog.addEventListener('close',()=>{
    controller?.abort()
    dialog.oncancel=null
  },{once:true})
  cancel.onclick=()=>{
    if (controller) controller.abort()
    else {
      dialog.oncancel=null
      back()
    }
  }
  $('shoot-choose').onclick=()=>files.click()
  $('shoot-folder').hidden=!('webkitdirectory' in directory)
  $('shoot-folder').onclick=()=>directory.click()
  files.onchange=directory.onchange=e=>{
    const chosen=Array.from(e.target.files)
    e.target.value=''
    if (!chosen.length) return
    run('Checking files…',async signal=>{
      const before=links.originals.size+links.profiles.size
      const unreadable=await matchFiles(shoot,links,chosen,{signal,onProgress:(n,total)=>report(`Checking ${n} / ${total}`,n,total)})
      if (unreadable) error.textContent='Could not read '+count(unreadable,'file')+'. Check file access and try again.'
      else if (links.originals.size+links.profiles.size===before) error.textContent='None matched. Select the exact files used for this shoot.'
    })
  }
  restore.onclick=()=>run('Preparing copies…',async signal=>{
    const onProgress=(n,total,phase)=>{
      if (phase==='commit') {
        committing=cancel.disabled=$('close').disabled=true
        report('Saving to library…')
      } else report(`Preparing ${n} / ${total}`,n,total)
    }
    const photos=await restoreShoot(ctx.library,shoot,links,{signal,onProgress})
    dialog.close()
    await ctx.select(photos[0])
    ctx.gallery()
    notify(count(photos.length,'photo')+' added to the library.')
  })
  run('Checking shoot…',async signal=>{
    shoot=await readShoot(file,{signal,onProgress:(n,total)=>report(`Checking ${n} / ${total}`,n,total)})
    await matchLibrary(shoot,links,ctx.library,{signal,onProgress:(n,total)=>report(`Checking library ${n} / ${total}`,n,total)})
  })
}
