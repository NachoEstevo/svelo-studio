import {isRaw} from '../lib/raw.js'
import {isPhotoFile} from '../lib/photo-file.js'
import {$,notify} from './shell.js'

let importing=false
export const importInProgress=()=>importing

export function updateComposeButton(ctx){
  $('compose-open').disabled=importing||!ctx.photo||!$('busy').hidden
}

export async function addPhotos(files,ctx) {
  if(!files.length||importing) return
  if(files.length===1&&/\.svelo-compose$/i.test(files[0].name))return ctx.compose(files[0])
  if(files.length===1&&/\.(?:(?:svelo|luma)(?:-sidecar)?|svelo-shoot)$/i.test(files[0].name)) {
    return (await import('./project.js')).openProject(ctx,files[0])
  }
  const status=$('import-status'),stop=$('stop-import')
  let cancel=false,index=0
  stop.onclick=()=>{cancel=true;stop.hidden=true}
  importing=true
  updateComposeButton(ctx)
  let first,failed=0,failure='',assumed=0,temporary=0
  for(const file of files) {
    index++
    try {
      if(!isPhotoFile(file)) throw Error()
      if(files.length>1||isRaw(file)||/\.(png|tiff?)$/i.test(file.name)){
        status.hidden=false
        stop.hidden=index===files.length
        status.firstChild.textContent=(isRaw(file)?'Developing ':'Importing ')+file.name+
          (files.length>1?' · '+index+' / '+files.length:'')
      }
      const photo=await ctx.library.add(file,!first)
      if(ctx.library.status(photo)==='temporary')temporary++
      if(photo.rasterColor==='sRGB (assumed)')assumed++
      if(!first) {first=photo;await ctx.select(first)}
    }catch(error){failed++;failure=error.message}
    if(cancel)break
  }
  status.hidden=true
  importing=false
  updateComposeButton(ctx)
  if(first&&files.length>1) ctx.gallery()
  if(temporary) notify((cancel?'Import stopped. ':'')+(failed?failed+' failed. ':'')+
    temporary+(temporary===1?' photo is':' photos are')+' only in this tab. Save a project before closing.',8000)
  else if(cancel)notify('Import stopped. Photos already added are in the library.')
  else if(failed===1&&failure)notify(failure,5500)
  else if(failed) notify('Unable to open '+failed+' file(s). Try JPEG, PNG, 16-bit RGB TIFF or WebP.',5000)
  else if(assumed) notify((files.length>1?files.length+' photos imported. ':'')+'Using sRGB for '+assumed+' untagged 16-bit '+(assumed===1?'photo.':'photos.'),5000)
  else if(files.length>1) notify(files.length+' photos imported')
}
