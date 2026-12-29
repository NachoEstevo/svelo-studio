import {activeAlbum,openAlbum,selectAlbum} from '../lib/albums.js'
import {isRaw} from '../lib/raw.js'
import {isPhotoFile} from '../lib/photo-file.js'
import {$,notify} from './shell.js'

let importing=false
export const importInProgress=()=>importing

export function updateComposeButton(ctx){
  const disabled=importing||!ctx.photo||!$('busy').hidden
  $('compose-open').disabled=disabled
  if($('remove-in-compose'))$('remove-in-compose').disabled=disabled
}

export async function addPhotos(files,ctx,folder) {
  if((!files.length&&!folder)||importing) return
  if(files.length===1&&/\.(?:(?:svelo|luma)(?:-sidecar)?|svelo-shoot|svelo-compose)$/i.test(files[0].name)) {
    if(ctx.photo&&/\.svelo-compose$/i.test(files[0].name))return ctx.compose(files[0])
    const {openProject,openFirstProject}=await import('./project.js')
    return ctx.photo?openProject(ctx,files[0]):openFirstProject(ctx,files[0])
  }
  const status=$('import-status'),stop=$('stop-import')
  const previous=ctx.photo,previousAlbum=folder&&activeAlbum(ctx.library.photos)
  const added=[]
  function updateAlbum(activate=true){
    const album=openAlbum(ctx.library.photos,folder.name,[...folder.existingIds,...added],folder.id,activate)
    if(album)folder.id=album.id
    return album
  }
  let cancel=false,index=0
  stop.onclick=()=>{cancel=true;stop.hidden=true}
  importing=true
  updateComposeButton(ctx)
  let first,failed=0,failure='',assumed=0,temporary=0
  for(const file of files) {
    index++
    try {
      if(!isPhotoFile(file)) throw Error()
      if(!ctx.photo||files.length>1||isRaw(file)||/\.(png|tiff?)$/i.test(file.name)){
        status.hidden=false
        stop.hidden=index===files.length
        status.firstChild.textContent=(isRaw(file)?'Developing ':'Importing ')+file.name+
          (files.length>1?' · '+index+' / '+files.length:'')
      }
      const photo=await ctx.library.add(file,!first)
      if(ctx.library.status(photo)==='temporary')temporary++
      if(photo.rasterColor==='sRGB (assumed)')assumed++
      if(folder)added.push(photo.id)
      if(!first) {
        first=photo
        if(folder)updateAlbum()
        else selectAlbum(null)
        await ctx.select(first)
      }
    }catch(error){failed++;failure=error.message}
    if(cancel)break
  }
  status.hidden=true
  if(folder&&!files.length){
    const album=updateAlbum()
    if(album)await ctx.select(ctx.library.photos.find(p=>p.id===album.ids[0]))
  }else if(added.length>1){
    // The editor is already live. Don't switch back if the user moved on.
    updateAlbum(false)
  }
  if(cancel&&first&&folder&&previous&&ctx.photo===first&&ctx.library.photos.includes(previous)){
    selectAlbum(previousAlbum?.id??null)
    await ctx.select(previous)
  }
  importing=false
  updateComposeButton(ctx)
  if(ctx.photo&&(files.length>1||folder)) ctx.gallery()
  if(temporary) notify((cancel?'Import stopped. ':'')+(failed?failed+' failed. ':'')+
    temporary+(temporary===1?' photo is':' photos are')+' only in this tab. Save a project before closing.',8000)
  else if(cancel)notify('Import stopped. Photos already added are in the library.')
  else if(failed===1&&failure)notify(failure,5500)
  else if(failed) notify('Unable to open '+failed+' file(s). Try JPEG, PNG, 16-bit RGB TIFF or WebP.',5000)
  else if(assumed) notify((files.length>1?files.length+' photos imported. ':'')+'Using sRGB for '+assumed+' untagged 16-bit '+(assumed===1?'photo.':'photos.'),5000)
  else if(files.length>1) notify(files.length+' photos imported')
}
