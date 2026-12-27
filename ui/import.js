import {isRaw} from '../lib/raw.js'
import {$,notify} from './shell.js'

let importing=false
export async function addPhotos(files,ctx) {
  if(!files.length||importing) return
  if(files.length===1&&/\.(?:svelo|luma)(?:-sidecar)?$/i.test(files[0].name)) {
    return (await import('./project.js')).openProject(ctx,files[0])
  }
  const status=$('import-status'),stop=$('stop-import')
  let cancel=false,index=0
  stop.onclick=()=>{cancel=true;stop.hidden=true}
  importing=true
  let first,failed=0,failure=''
  for(const file of files) {
    index++
    try {
      if(!isRaw(file)&&!/^(image\/(jpeg|png|avif|webp|heic|heif))$/i.test(file.type)&&!/[.](jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) throw Error()
      if(files.length>1||isRaw(file)){
        status.hidden=false
        stop.hidden=index===files.length
        status.firstChild.textContent=(isRaw(file)?'Developing ':'Importing ')+file.name+
          (files.length>1?' · '+index+' / '+files.length:'')
      }
      const photo=await ctx.library.add(file,!first)
      if(!first) {first=photo;await ctx.select(first)}
    }catch(error){failed++;failure=error.message}
    if(cancel)break
  }
  status.hidden=true
  importing=false
  if(first&&files.length>1) ctx.gallery()
  if(cancel)notify('Import stopped. Photos already added are in the library.')
  else if(failed===1&&failure)notify(failure,5500)
  else if(failed) notify('Unable to open '+failed+' file(s). Try JPEG, PNG or WebP.',5000)
  else if(files.length>1) notify(files.length+' photos imported')
}
