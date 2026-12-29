import {$,notify} from './shell.js'
import {icon} from './icons.js'
import {importInProgress} from './import.js'

export function finishLaunch(){
  const launch=$('launch')
  if(!launch)return
  if(launch.contains($('import-status')))$('stage').append($('import-status'))
  launch.remove()
  $('studio').inert=false
}

export async function pickFolder(ctx){
  try{
    const {openFolder}=await import('./folders.js')
    openFolder(ctx)
  }catch(error){notify('Could not open the folder picker. '+error.message)}
}

export function welcome(ctx){
  const launch=$('launch')
  launch.classList.add('welcome')
  launch.removeAttribute('role')
  launch.removeAttribute('aria-live')
  launch.querySelector('i').remove()
  launch.querySelector('span').remove()
  launch.querySelector('a').remove()
  launch.insertAdjacentHTML('beforeend',`
    <p>Open photos or drop them here to start editing.</p>
    <div class="launch-actions">
      <button id="open-photos" class="primary">${icon('image',18)}Open photos</button>
      <button id="open-folder" class="outline">${icon('folder',18)}Open folder</button>
    </div>
    <button id="explore">Try sample photos ${icon('right',15)}</button>
    <small>Photos stay on this device.</small>`)
  launch.append($('import-status'))
  $('open-folder').onclick=()=>pickFolder(ctx)
  $('open-photos').onclick=()=>$('files').click()
  $('explore').onclick=async()=>{
    if(importInProgress())return
    launch.classList.add('opening')
    await ctx.select(ctx.library.photos.find(p=>p.demo))
  }
}

// Earlier versions saved Fitz Roy as the active photo on every first visit.
// Preserve deliberate edits and compositions when upgrading those libraries.
export async function untouchedDefault(photo){
  if(photo?.id!=='demo-1'||photo.rating)return false
  const data=photo.data
  if(data&&(data.cursor!==1||data.history.length!==2||data.history[1].label!=='Andean light'))return false
  try{
    const {compositionIds}=await import('../lib/compose/storage.js')
    return !(await compositionIds()).has(photo.id)
  }catch{return false}
}
