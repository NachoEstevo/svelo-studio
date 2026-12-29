import {$,cancelDrag,modal,notify} from './shell.js'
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
    if(ctx.composing||$('compose-open').disabled)return
    cancelDrag()
    const opener=file==='remove-open'?$('remove-in-compose'):null
    ctx.composing=true
    $('studio').inert=true
    try{
      const [{openCompose}]=await Promise.all([
        import('./compose/index.js'),...['studio','panel','project','output','context'].map(style)
      ])
      await openCompose(ctx,file)
    }catch(error){
      if(error.name!=='AbortError')notify(error.message,6000)
    }finally{
      $('studio').inert=false
      ctx.composing=false
      refreshIndex()
      const target=opener?.isConnected?opener:$('compose-open')
      target.focus({preventScroll:true})
      ctx.draw()
    }
  }
  $('compose-open').onclick=()=>ctx.compose()
}

const examples={
  compose:{mode:'title',name:'Fitz Roy · Layers',title:'A title behind Fitz Roy',
    description:'Place a title behind the peaks. Svelo will separate the mountains from the sky on your device and add three editable layers to a new copy.'},
  type:{mode:'type',name:'Fitz Roy · Type',title:'A mountain inside a word',
    description:'Use the peaks of Fitz Roy to fill a word. Edit the letters and move the photo inside them independently.'},
  remove:{mode:'remove',photo:'4',credit:'Valentina Kondrasyuk',alt:'A person with an umbrella on a forest road',
    name:'Misty Forest · Remove',title:'Remove a distraction',
    description:'Svelo will select the person with the umbrella and generate the missing background on this device. Compare Before and After, refine the selection, then apply the repair on its own layer.'},
  cutout:{mode:'cutout',photo:'portrait',credit:'Kateryna Hliznitsova',alt:'Daylight portrait',name:'Daylight · Cutout',title:'Change a portrait background',
    description:'Svelo will separate the person on your device. Pick a background color or hide the Backdrop layer to see the cutout.'}
}

export function composeExample(ctx,example){
  if($('dialog').open)return
  const item=examples[example]
  const {photo:asset='1',credit='Andrew Svk',alt='Fitz Roy at sunrise'}=item
  const preview=asset==='portrait'?asset:asset+'-small'
  modal(item.title,`<img src="/assets/photos/${preview}.jpg" alt="${alt}">
    <p>${item.description}</p>
    <p class="hint">Photo by ${credit}. Your current photo and any earlier composition stay untouched.</p>
    <button id="cp-demo" class="primary">Open a copy in Compose</button>`)
  const button=$('cp-demo')
  button.onclick=async()=>{
    button.disabled=true
    button.textContent='Opening a copy…'
    try{
      const response=await fetch('/assets/photos/'+asset+'.jpg')
      if(!response.ok)throw Error('Could not load the sample photo.')
      const file=new File([await response.blob()],item.name+'.jpg',{type:'image/jpeg'})
      if(!button.isConnected||!$('dialog').open)return
      const project=asset!=='1'?undefined:{data:newEdits('demo-1'),source:{width:2560,height:1707}}
      const photo=await ctx.library.add(file,true,project)
      if(!button.isConnected||!$('dialog').open)return ctx.gallery()
      $('dialog').close()
      await ctx.select(photo)
      if(ctx.photo===photo)await ctx.compose(item.mode)
    }catch(error){
      button.disabled=false
      button.textContent='Try again'
      notify(error.message,5500)
    }
  }
}
