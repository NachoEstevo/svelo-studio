import {colorMatch,matchProfile,protectMatch} from '../lib/color-match.js'
import {selectionPixels} from '../lib/selection-source.js'
import {button} from './icons.js'
import {$,modal} from './shell.js'

export function colorMatchControl(parent,ctx){
  parent.insertAdjacentHTML('beforeend',button('color-match','Color match from reference','image','Color match…','outline',16))
  $('color-match').onclick=()=>openMatch(ctx)
}

async function readFrame(blob,signal){
  const bitmap=await createImageBitmap(blob)
  try{
    signal.throwIfAborted()
    const frame=document.createElement('canvas')
    const scale=Math.min(1,720/Math.max(bitmap.width,bitmap.height))
    frame.width=Math.max(1,Math.round(bitmap.width*scale))
    frame.height=Math.max(1,Math.round(bitmap.height*scale))
    const paint=frame.getContext('2d')
    paint.imageSmoothingQuality='high'
    paint.drawImage(bitmap,0,0,frame.width,frame.height)
    const shrink=Math.min(1,240/Math.max(frame.width,frame.height))
    const pixels=selectionPixels(frame,Math.max(1,Math.round(frame.width*shrink)),Math.max(1,Math.round(frame.height*shrink)))
    return {frame,profile:matchProfile(pixels)}
  }finally{bitmap.close()}
}

function openMatch(ctx){
  modal('Color match',`
    <div class="match-pair">
      <div><div class="row">Reference
        <button class="outline" id="match-pick" autofocus>Choose photo…</button>
        <input hidden type="file" id="match-file" accept="image/jpeg,image/png,image/webp"></div>
        <div id="match-reference" class="match-frame" role="img" aria-label="Reference photo">JPEG, PNG or WebP</div>
      </div>
      <div><div class="row"><span id="match-label">Current edit</span>
        <button id="match-before" class="outline" disabled aria-pressed="false">Before</button></div>
        <div id="match-photo" class="match-frame" role="img" aria-label="Photo preview"></div>
      </div>
    </div>
    <div class="match-options">
      <label>Match<select id="match-mode">
        <option value="both">Tone and palette</option><option value="tone">Tone only</option><option value="palette">Palette only</option>
      </select></label>
      <label><span class="quality">Amount <span id="match-value">75%</span></span>
        <input type="range" aria-label="Match amount" id="match-amount" min="0" max="100" value="75"></label>
    </div>
    <p id="match-status" role="status" class="hint"></p>
    <div class="row end"><label id="match-protection"><input type="checkbox" id="match-protect" checked>Protect detail</label><button id="match-cancel">Cancel</button><button id="match-apply" class="primary" disabled>Apply match</button></div>
  `,'color-match-dialog')
  const dialog=$('dialog'),file=$('match-file'),amount=$('match-amount'),mode=$('match-mode')
  const status=$('match-status'),apply=$('match-apply'),before=$('match-before')
  const base=ctx.s,samples=ctx.engine.curve(base.curves[0])
  const lifecycle=new AbortController(),{signal}=lifecycle
  let source,reference,result,patch,timer,revision=0
  function show(){
    const current=before.getAttribute('aria-pressed')==='true'||!result
    $('match-label').textContent=current?'Current edit':'Matched'
    $('match-photo').replaceChildren((current?source:result).frame)
  }
  async function preview(id){
    try{
      const strength=+amount.value
      let changes=colorMatch(base,samples,source.profile,reference.profile,strength,mode.value)
      // Check the real render, including prior grades, local adjustments and
      // LUTs. Leave room for strong casts at either end of the histogram.
      for(let pass=0;pass<=2;pass++){
        const blob=await ctx.matchPreview({...base,...changes},signal)
        if(signal.aborted||id!==revision)return
        const candidate=await readFrame(blob,signal)
        if(signal.aborted||id!==revision)return
        const correction=strength&&protectMatch(changes,source.profile,candidate.profile,strength,mode.value)
        if(correction&&pass<2&&$('match-protect').checked){
          changes=correction
          continue
        }
        patch=changes
        result=candidate
        show()
        before.disabled=false
        apply.disabled=!strength
        const note=mode.value==='tone'?'Tone curve':mode.value==='palette'?'Saturation and Color grading':'Tone curve, Saturation and Color grading'
        status.textContent=(correction?'Some colors may clip. ':'')+'Fine-tune in '+note+'.'
        return
      }
    }catch(error){
      if(!signal.aborted&&id===revision)status.textContent=error.message
    }
  }
  function update(){
    $('match-value').textContent=amount.value+'%'
    if(!source||!reference)return
    const id=++revision
    clearTimeout(timer)
    apply.disabled=true
    status.textContent='Updating preview…'
    timer=setTimeout(()=>preview(id),85)
  }
  dialog.addEventListener('close',()=>{
    lifecycle.abort()
    clearTimeout(timer)
    if(file.isConnected)dialog.replaceChildren()
  },{once:true})
  $('match-cancel').onclick=()=>dialog.close()
  $('match-pick').onclick=()=>file.click()
  file.onchange=async()=>{
    const photo=file.files[0]
    if(!photo)return
    file.value=''
    const id=++revision
    clearTimeout(timer)
    apply.disabled=before.disabled=true
    before.setAttribute('aria-pressed','false')
    before.classList.remove('active')
    reference=result=null
    if(source)show()
    $('match-reference').replaceChildren()
    $('match-reference').title=''
    status.textContent='Reading reference…'
    try{
      const next=await readFrame(photo,signal)
      if(signal.aborted||id!==revision)return
      reference=next
      $('match-reference').replaceChildren(next.frame)
      $('match-reference').title=photo.name
      update()
    }catch{
      if(!signal.aborted&&id===revision)status.textContent='Choose a readable JPEG, PNG or WebP with opaque pixels.'
    }
  }
  amount.oninput=mode.onchange=$('match-protect').onchange=update
  before.onclick=()=>{
    const pressed=before.getAttribute('aria-pressed')!=='true'
    before.setAttribute('aria-pressed',pressed)
    before.classList.toggle('active',pressed)
    show()
  }
  apply.onclick=()=>{
    dialog.close()
    if(ctx.s!==base)return ctx.notify('The active photo changed. Open Color match again.')
    Object.assign(base,patch)
    ctx.commit('Color match · '+mode.selectedOptions[0].textContent)
    ctx.refresh()
  }
  status.textContent='Your reference stays on this device and is never saved in the library.'
  ctx.matchPreview(base,signal).then(blob=>readFrame(blob,signal)).then(frame=>{
    if(signal.aborted)return
    source=frame
    show()
    update()
  }).catch(error=>{
    if(!signal.aborted){
      $('match-pick').disabled=true
      status.textContent='Could not preview this edit. '+error.message
    }
  })
}
