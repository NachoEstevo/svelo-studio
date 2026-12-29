import {exportDeep} from '../../render/compose/deep.js'
import {outputSize} from '../../render/compose/output.js'
import {createCompositor} from '../../render/compose/index.js'

// Keep the export form alive so Back, Cancel and repeated comparisons retain
// the selected layers, destination, filename, dimensions and gamut.
export async function linearPreview(form,doc,sources,options){
  const dialog=form.closest('dialog'),heading=dialog.querySelector('h2')
  const oldTitle=heading.textContent,previousScroll=dialog.scrollTop
  const maxEdge=Math.min(1440,options.maxEdge||Infinity)
  const {width,height}=outputSize(doc,maxEdge)
  const controller=new AbortController(),{signal}=controller
  const panel=document.createElement('section')
  panel.id='cp-proof'
  panel.innerHTML=`<div class="cp-proof-frame">
    <img class="cp-out-swatch" alt="Linear composite" hidden>
    <canvas class="cp-out-swatch" aria-label="Standard composite" hidden></canvas>
    <p role="status" aria-live="polite">Preparing preview…</p></div>
    <div class="cp-proof-footer">
      <div class="cp-tabs"><button type="button" disabled>Stage</button>
      <button type="button" disabled class="active">Linear</button></div>
      <span class="hint">${options.colorSpace==='display-p3'?'Display P3':'sRGB'} · ${width} × ${height}</span>
      <button type="button" class="outline">Back</button>
    </div>`
  const [stage,linear,back]=panel.querySelectorAll('button')
  const canvas=panel.querySelector('canvas'),image=panel.querySelector('img'),progress=panel.querySelector('p')
  let url
  function show(standard){
    canvas.hidden=!standard
    image.hidden=standard
    stage.classList.toggle('active',standard)
    linear.classList.toggle('active',!standard)
    stage.setAttribute('aria-pressed',standard)
    linear.setAttribute('aria-pressed',!standard)
  }
  function leave(){
    controller.abort()
    if(url)URL.revokeObjectURL(url)
    canvas.width=0
    panel.remove()
    dialog.removeEventListener('close',leave)
    dialog.removeEventListener('cancel',cancel)
    if(!form.isConnected)return
    dialog.classList.remove('cp-proof-open')
    heading.textContent=oldTitle
    form.hidden=false
    dialog.scrollTop=previousScroll
    if(dialog.open)form.querySelector('#cp-linear').focus({preventScroll:true})
  }
  function cancel(e){e.preventDefault();leave()}
  dialog.addEventListener('close',leave,{once:true})
  dialog.addEventListener('cancel',cancel)
  back.onclick=leave
  form.hidden=true
  dialog.classList.add('cp-proof-open')
  heading.textContent='Linear preview'
  dialog.append(panel)
  dialog.scrollTop=0
  back.focus({preventScroll:true})
  try{
    const blob=await exportDeep(doc,{...options,maxEdge,signal,
      onProgress:value=>{progress.textContent='Rendering… '+Math.round(value*100)+'%'}})
    signal.throwIfAborted()
    image.src=url=URL.createObjectURL(blob)
    await image.decode()
    signal.throwIfAborted()
    const compositor=createCompositor(canvas)
    try{compositor.draw(doc,sources,{width,height})}finally{compositor.dispose()}
    stage.disabled=linear.disabled=false
    stage.onclick=()=>show(true)
    linear.onclick=()=>show(false)
    progress.hidden=true
    show(false)
  }catch(error){
    if(!signal.aborted)progress.textContent=error.message||'Could not render this preview.'
  }
}
