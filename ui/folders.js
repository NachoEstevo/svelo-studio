import {$,escape} from './shell.js'
import {icon} from './icons.js'
import {addPhotos,importInProgress} from './import.js'
import {scanFolder} from '../lib/folders.js'

// Retain one read handle for an explicit rescan in this tab. File objects
// and the relative paths shown for review live only as long as the dialog.
const recent=new WeakMap()
const albumIds=new WeakMap()
const pageSize=80
const size=n=>n>=2**30?(n/2**30).toFixed(1)+' GB':n>=2**20?(n/2**20).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'

function controls() {
  return `<div class="row"><h2 id="folder-heading">Open folder</h2>
      <button id="folder-close" aria-label="Close">${icon('x')}</button></div>
    <p id="folder-help"></p>
    <div id="folder-source">
      <strong>${icon('folder',18)}<span id="folder-name"></span></strong>
      <button id="folder-rescan" hidden>Rescan</button>
      <button id="folder-forget" hidden>Forget</button>
    </div>
    <div class="row" id="folder-pickers">
      <button class="outline" id="folder-choose">Choose folder</button>
      <button class="outline" id="folder-files">Select files</button>
      <input type="file" id="folder-directory" multiple webkitdirectory hidden>
      <input type="file" id="folder-input" multiple hidden>
    </div>
    <p id="folder-status" role="status"></p>
    <p id="folder-error" class="error" role="alert"></p>
    <div id="folder-review" hidden>
      <div class="row"><label><input id="folder-all" type="checkbox">Select all</label>
        <span id="folder-size"></span></div>
      <div id="folder-list"></div>
      <div id="folder-pages" class="row" hidden>
        <button id="folder-prev">Previous</button><span id="folder-page"></span>
        <button id="folder-next">Next</button>
      </div>
    </div>
    <div class="project-actions">
      <button id="folder-cancel" class="outline">Cancel</button>
      <button id="folder-import" class="primary" disabled>Import</button>
    </div>`
}

function summary({items,existing,duplicates,skipped,unreadable}) {
  const parts=[items.length?items.length+' new':existing?'No new photos':'No supported photos found']
  if (existing) parts.push(existing+' in library')
  if (duplicates) parts.push(duplicates+(duplicates===1?' duplicate':' duplicates'))
  if (skipped) parts.push(skipped+' skipped')
  if (unreadable) parts.push(unreadable+' unreadable')
  return parts.join(' · ')
}

export function openFolder(ctx) {
  const {library}=ctx
  const dialog=document.createElement('dialog')
  dialog.id='folder-dialog'
  dialog.setAttribute('aria-labelledby','folder-heading')
  dialog.innerHTML=controls()
  const parent=$('dialog').open?$('dialog'):document.body
  parent.append(dialog)
  dialog.onkeydown=event=>event.stopPropagation()
  const directory=$('folder-directory'),files=$('folder-input')
  const choose=$('folder-choose'),rescan=$('folder-rescan'),forget=$('folder-forget')
  const selectFiles=$('folder-files'),status=$('folder-status'),error=$('folder-error')
  const all=$('folder-all'),list=$('folder-list'),review=$('folder-review'),submit=$('folder-import')
  const controller=new AbortController()
  const {signal}=controller
  const supportsDirectory='webkitdirectory' in directory
  let native=typeof window.showDirectoryPicker==='function'
  let folder,items=[],selected=new Set(),page=0
  files.accept=$('files').accept.split(',').filter(type=>!/^\.(svelo|luma)/i.test(type)).join(',')

  function describe(name='') {
    const saved=recent.get(library)
    $('folder-name').textContent=name||saved?.name||''
    $('folder-source').hidden=!name&&!saved
    rescan.hidden=forget.hidden=!saved
    choose.hidden=!native&&!supportsDirectory
    $('folder-help').textContent=native||supportsDirectory
      ?'Open a local album including subfolders. Originals stay untouched.'
      :'Folder access is unavailable here. Select several photos at once.'
  }

  function selection() {
    all.checked=selected.size>0&&selected.size===items.length
    all.indeterminate=selected.size>0&&!all.checked
    const reopen=!items.length&&folder?.existingIds.length
    submit.disabled=!selected.size&&!reopen
    submit.textContent=reopen?'Open album':selected.size?'Import '+selected.size+(selected.size===1?' photo':' photos'):'Import'
    let bytes=0
    for (const item of selected) bytes+=item.file.size
    $('folder-size').textContent=selected.size+' selected · '+size(bytes)
  }
  function showPage() {
    const start=page*pageSize
    list.innerHTML=items.slice(start,start+pageSize).map((item,i)=>{
      const {path,file}=item
      const folder=path.slice(0,-file.name.length)
      return `<label title="${escape(path)}">
        <input type="checkbox" data-index="${start+i}" ${selected.has(item)?'checked':''}>
        <span><strong>${escape(file.name)}</strong>${folder?'<small>'+escape(folder)+'</small>':''}</span>
        <small>${size(file.size)}</small>
      </label>`
    }).join('')
    list.scrollTop=0
    $('folder-pages').hidden=items.length<=pageSize
    $('folder-page').textContent=(page+1)+' / '+Math.ceil(items.length/pageSize)
    $('folder-prev').disabled=page===0
    $('folder-next').disabled=start+pageSize>=items.length
    selection()
  }

  function clearReview() {
    review.hidden=true
    list.replaceChildren()
    folder=null
    items=[]
    selected.clear()
    page=0
    submit.disabled=true
    submit.textContent='Import'
    status.textContent=error.textContent=''
  }
  async function scan(source) {
    clearReview()
    const handle=source.kind==='directory'
    if (handle) recent.set(library,source)
    else recent.delete(library)
    const name=handle?source.name:source[0]?.webkitRelativePath?.split('/')[0]
    describe(name||'Selected files')
    status.textContent='Scanning…'
    choose.disabled=rescan.disabled=selectFiles.disabled=forget.disabled=true
    try {
      const result=await scanFolder(source,library,{signal,onProgress:message=>status.textContent=message})
      if (!dialog.open||signal.aborted) return
      status.textContent=summary(result)
      if (result.unchecked) error.textContent='Some duplicates could not be checked. Review your selection.'
      if(name)folder={name,existingIds:result.existingIds,id:albumIds.get(source)}
      items=result.items
      if (items.length) {
        selected=new Set(items)
        review.hidden=false
        showPage()
      } else selection()
    } catch {
      status.textContent=''
      error.textContent='Could not read the folder. Choose it again or select individual photos.'
    } finally {
      choose.disabled=rescan.disabled=selectFiles.disabled=forget.disabled=false
    }
  }

  const pick=input=>{
    input.value=''
    input.click()
  }
  async function open(resume) {
    if (!resume&&!native) return pick(supportsDirectory?directory:files)
    try {
      let handle
      if (resume) {
        handle=recent.get(library)
        clearReview()
        if (handle.requestPermission&&await handle.requestPermission({mode:'read'})!=='granted') {
          error.textContent='Read access was denied. Choose the folder again or select files.'
          return
        }
      } else handle=await window.showDirectoryPicker({id:'svelo-import',mode:'read'})
      if (dialog.open&&!signal.aborted) await scan(handle)
    } catch (reason) {
      if (!dialog.open||signal.aborted||reason.name==='AbortError') return
      if (!resume) native=false
      describe()
      error.textContent=supportsDirectory?'Access unavailable. Try the browser folder picker or select files.':
        'Folder access unavailable. Select individual photos.'
    }
  }

  $('folder-cancel').onclick=$('folder-close').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    controller.abort()
    dialog.remove()
  }
  choose.onclick=event=>{if (event.isTrusted) open(false)}
  rescan.onclick=event=>{if (event.isTrusted) open(true)}
  forget.onclick=()=>{
    recent.delete(library)
    dialog.close()
  }
  selectFiles.onclick=event=>{if (event.isTrusted) pick(files)}
  directory.onchange=files.onchange=event=>{
    const input=event.target
    if (dialog.open&&input.files.length) scan([...input.files])
  }
  $('folder-prev').onclick=()=>{page--;showPage()}
  $('folder-next').onclick=()=>{page++;showPage()}
  list.onchange=({target})=>{
    const item=items[Number(target.dataset.index)]
    if (target.checked) selected.add(item)
    else selected.delete(item)
    selection()
  }
  all.onchange=()=>{
    selected=new Set(all.checked?items:[])
    showPage()
  }
  submit.onclick=()=>{
    if (importInProgress()) {
      error.textContent='Wait for the current import to finish, then try again.'
      return
    }
    const queue=items.filter(item=>selected.has(item)).map(item=>item.file)
    dialog.close()
    if(parent!==document.body)parent.close()
    const handle=recent.get(library)
    addPhotos(queue,ctx,folder).then(()=>{
      if(handle&&folder?.id)albumIds.set(handle,folder.id)
    })
  }
  describe()
  dialog.showModal()
  if (importInProgress()) {
    error.textContent='Close this panel and reopen it when the current import finishes.'
    choose.disabled=selectFiles.disabled=rescan.disabled=true
  } else if (!recent.has(library)) open(false)
}
