import { $ } from './shell.js'
import { persistenceStatus, requestPersistence, storageSpace } from '../lib/storage.js'

export const storagePanel=`
  <details id="browser-storage">
    <summary>Browser storage <span id="storage-state" role="status">Checking…</span>
      <span id="storage-space" class="hint">Estimating site storage…</span>
    </summary>
    <p class="hint" id="storage-detail"></p>
    <button class="outline" id="storage-persist" aria-describedby="storage-detail" hidden>Request persistent storage</button>
    <p class="hint">Clearing site data removes your library and recovery points. Use <strong>Save project</strong> for a separate backup.</p>
  </details>`

const messages={
  'best-effort':['Best effort','Your browser may clear this site’s data when space runs low.'],
  persistent:['Persistent','Your browser granted persistent storage for this site. Space limits still apply.'],
  declined:['Not granted','Your browser declined the request. It may clear this site’s data when space runs low.'],
  unavailable:['Unavailable','This browser does not offer persistent storage here.'],
  unknown:['Unknown','Svelo couldn’t check whether this site has persistent storage.'],
  failed:['Request failed','Svelo couldn’t confirm persistent storage. Check your browser’s site settings.'],
  disconnected:['Library unavailable','Changes in this tab cannot be saved to the browser library. Save a project before closing.']
}

function size(bytes) {
  if (!bytes) return '0 B'
  if (bytes<2**20) return '<1 MiB'
  if (bytes<2**30) return Math.floor(bytes/2**20)+' MiB'
  return (bytes/2**30).toFixed(1)+' GiB'
}

export function setupBrowserStorage(canSave) {
  const state=$('storage-state'),detail=$('storage-detail'),space=$('storage-space')
  const button=$('storage-persist')
  let storage,canRequest=false,revision=0
  try {
    storage=navigator.storage
    canRequest=typeof storage?.persist==='function'
  } catch { /* Site storage may be blocked. */ }

  async function refreshSpace() {
    const check=++revision
    const estimate=await storageSpace(storage)
    if (check!==revision || !space.isConnected) return
    if (!estimate) {
      space.textContent='Site storage estimate unavailable'
      return
    }
    const {usage,available}=estimate
    space.textContent='Estimated · '+size(usage)+' used · '+(available===null?'Limit unknown':size(available)+' available')
  }

  function display(status) {
    if (!state.isConnected) return
    const [label,description]=messages[status]
    state.textContent=label
    state.dataset.state=status
    const request=canRequest && ['best-effort','unknown','failed'].includes(status)
    detail.textContent=description+(request && status==='best-effort'?' Persistent storage helps prevent this.':'')
    if (!request && document.activeElement===button) state.closest('summary').focus()
    button.hidden=!request
    button.disabled=false
  }
  button.onclick=async event=>{
    if (!event.isTrusted || button.disabled || button.hidden) return
    button.disabled=true
    state.textContent='Requesting…'
    state.dataset.state='requesting'
    display(await requestPersistence(storage))
    if (space.isConnected) refreshSpace()
  }
  if (canSave) persistenceStatus(storage).then(display)
  else display('disconnected')
  refreshSpace()
  return refreshSpace
}
