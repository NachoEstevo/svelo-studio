import {$,cancelDrag,modal,notify} from './shell.js'
import {importInProgress} from './import.js'
import {newEdits} from '../lib/settings.js'

// Keep the editor's first render independent of the second workspace.
function style(name){
  const href=new URL('./compose/'+name+'.css',import.meta.url).href
  if(document.querySelector('link[href="'+href+'"]')?.sheet)return
  return new Promise((resolve,reject)=>{
    const link=document.createElement('link')
    link.rel='stylesheet'
    link.href=href
    link.onload=resolve
    link.onerror=()=>{
      link.remove()
      reject(Error('Compose could not load its controls. Try again when online.'))
    }
    document.head.append(link)
  })
}

export function connectCompose(ctx){
  // Read just the keys. Opening the library must never decode placed images.
  ctx.compositions=new Set()
  async function refreshIndex(){
    if(ctx.composing)return
    try{
      const {compositionIds}=await import('../lib/compose/storage.js')
      const next=await compositionIds()
      if(ctx.composing)return
      if(ctx.compositions.size===next.size&&[...next].every(id=>ctx.compositions.has(id)))return
      ctx.compositions=next
      ctx.gallery()
    }catch{} // A temporary session can still open the editor.
  }
  refreshIndex()
  window.addEventListener('focus',refreshIndex)
  ctx.compose=async file=>{
    if(ctx.composing||importInProgress()||!ctx.photo||!$('busy').hidden)return
    cancelDrag()
    ctx.composing=true
    $('studio').inert=true
    try{
      const [{openCompose}]=await Promise.all([
        import('./compose/index.js'),...['studio','panel','project','output'].map(style)
      ])
      await openCompose(ctx,file)
    }catch(error){
      if(error.name!=='AbortError')notify(error.message,6000)
    }finally{
      $('studio').inert=false
      ctx.composing=false
      refreshIndex()
      $('compose-open').focus({preventScroll:true})
      ctx.draw()
    }
  }
  $('compose-open').onclick=()=>ctx.compose()
}

export function composeExample(ctx,example){
  if($('dialog').open)return
  const type=example==='type'
  const description=type?'Use the peaks of Fitz Roy to fill a word. Edit the letters and move the photo inside them independently.':
    'Place a title behind the peaks. Svelo will separate the mountains from the sky on your device and add three editable layers to a new copy.'
  modal(type?'A mountain inside a word':'A title behind Fitz Roy',`<img src="/assets/photos/1-small.jpg" alt="Fitz Roy at sunrise">
    <p>${description}</p>
    <p class="hint">Photo by Andrew Svk. Your current photo and any earlier composition stay untouched.</p>
    <button id="cp-demo" class="primary">Open a copy in Compose</button>`)
  const button=$('cp-demo')
  button.onclick=async()=>{
    button.disabled=true
    button.textContent='Opening a copy…'
    try{
      const response=await fetch('/assets/photos/1.jpg')
      if(!response.ok)throw Error('Could not load the sample photo.')
      const file=new File([await response.blob()],type?'Fitz Roy · Type.jpg':'Fitz Roy · Layers.jpg',{type:'image/jpeg'})
      if(!button.isConnected||!$('dialog').open)return
      const photo=await ctx.library.add(file,true,{data:newEdits('demo-1'),source:{width:2560,height:1707}})
      if(!button.isConnected||!$('dialog').open)return ctx.gallery()
      $('dialog').close()
      await ctx.select(photo)
      if(ctx.photo===photo)await ctx.compose(type?'type':'title')
    }catch(error){
      button.disabled=false
      button.textContent='Try again'
      notify(error.message,5500)
    }
  }
}
