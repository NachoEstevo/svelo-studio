import {newEdits,record,styleFrom,applyStyle,checkStyle} from './settings.js'
import {decode} from './preview.js'

export async function applySettings(ctx,renderer,photos) {
  const {library,photo:source}=ctx
  const edits=styleFrom(ctx.s)
  const targets=[...new Set(photos)].filter(p=>library.photos.includes(p)&&p!==source)
  // Check the whole selection before replacing any history branches.
  for(const {name,data} of targets) {
    if(!data)continue
    try {checkStyle(data.history[data.cursor].settings,edits)}
    catch(error){throw Error(name+' — '+error.message)}
  }
  let changed=0,failed=0
  for(const photo of targets) {
    photo.data??=newEdits(photo.id)
    const data=photo.data
    const next=applyStyle({...data.history[data.cursor].settings},edits)
    if(!record(data,next,'Sync from '+source.name)) continue
    changed++
    const revision=data.history[data.cursor]
    await library.save(photo)
    try {
      const image=await decode(await library.original(photo.id),data.process,{preview:true})
      const blob=await renderer.exportImage(image,next,{maxEdge:300,type:'image/jpeg',quality:.88})
      if(data.history[data.cursor]===revision) await library.updateThumb(photo,blob)
    } catch {failed++}
    if(photo===ctx.photo) ctx.jump(data.cursor)
  }
  ctx.gallery()
  if(failed) ctx.notify('Settings applied. Some previews could not be refreshed.')
  return changed
}
