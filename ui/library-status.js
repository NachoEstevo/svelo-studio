import {$} from './shell.js'

export const statusLabel={temporary:'Temporary photo',unsaved:'Unsaved edits',conflict:'Changed in another tab'}

export function setupStorage(ctx) {
  const button=document.createElement('button')
  button.id='storage-warning'
  button.setAttribute('aria-live','polite')
  $('stage').append(button)
  const {library}=ctx
  function confirmLeave(event) {
    event.preventDefault()
    event.returnValue=true
  }
  function refresh() {
    const n=library.unsaved
    if (n||library.saving) window.addEventListener('beforeunload',confirmLeave)
    else window.removeEventListener('beforeunload',confirmLeave)
    button.setAttribute('aria-busy',String(library.saving))
    button.hidden=!n
    if (!n) return
    const state=ctx.photo&&library.status(ctx.photo)
    button.textContent=n===1&&state?statusLabel[state]+' · Save project':
      n+(n===1?' unsaved photo':' unsaved photos')+' · Review'
    button.title='Some changes only exist in this tab. Save a project before closing.'
  }
  button.onclick=async()=>{
    if (library.unsaved===1&&library.status(ctx.photo)) return $('project').click()
    const {openLibraryGrid}=await import('./library.js')
    openLibraryGrid(ctx,true)
  }
  library.onStorageChange=ctx.refreshStorage=refresh
  refresh()
}
