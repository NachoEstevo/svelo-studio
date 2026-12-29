import {originalDocument} from '../../lib/compose/original.js'
import {exportBase} from '../../lib/project-batch.js'
import {exportPsd} from '../../render/compose/psd.js'
import {download} from '../dialogs.js'
import {notify} from '../shell.js'
import {discardUnused,prepare} from './media.js'

export function savePsd(s){
  const current=s.doc
  const name=exportBase(s.ctx.photo.name.replace(/\.[^.]+$/,''))+'.psd'
  return s.run('Exporting PSD…',async(signal,onProgress)=>{
    const sources=new Map()
    try{
      const doc=await originalDocument(current,signal)
      await Promise.all([prepare(sources,doc,signal,true),document.fonts.ready])
      const blob=await exportPsd(doc,sources,{signal,onProgress})
      signal.throwIfAborted()
      download(blob,name)
      notify(name+' · '+(blob.size/1048576).toFixed(2)+' MiB')
    }finally{discardUnused(sources)}
  })
}
