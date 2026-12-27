import {cloneEdits} from '../lib/edit-media.js'
import {$,modal,notify} from './shell.js'
import {icon} from './icons.js'
import {maxProfileSize,proofInput} from '../lib/proof.js'

async function simulate(file,options,signal) {
  if (file.size>maxProfileSize||options.display?.size>maxProfileSize) throw Error('Choose an ICC profile up to 32 MB.')
  const worker=new Worker(new URL('../lib/proof-worker.js',import.meta.url),{type:'module'})
  let timer
  try {
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(Error('Cancelled.')),{once:true})
      timer=setTimeout(()=>reject(Error('Profile processing timed out. Try a smaller file.')),30000)
      worker.onerror=()=>reject(Error('The local proof worker stopped. Try another profile.'))
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.postMessage({file,options})
    })
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}

// Preserve the original and the full edit history. The proof table is
// transient view state and never goes into a saved edit or its thumbnail.
async function proofCopy(ctx) {
  const {photo,library}=ctx
  const original=await library.original(photo.id)
  const name=photo.name.replace(/(\.[^.]+)?$/,' - Print$1')
  const file=new File([original],name,{type:original.type})
  const data=cloneEdits(photo.data)
  const copy=await library.add(file,true,{source:photo,rating:photo.rating,data})
  await ctx.select(copy)
}

const checked=on=>on?'checked':''

export function setupProof(ctx) {
  const opener=$('proof')
  let saved,switching
  const chip=document.createElement('div')
  chip.id='proof-badge'
  chip.hidden=true
  chip.innerHTML=`
    <button id="proof-settings" title="Proof settings"><span>Proof</span><small></small></button>
    <button id="proof-gamut-switch" title="Highlight colors outside the print gamut" aria-label="Print gamut warning">
      <i></i>Gamut
    </button>
    <button id="proof-stop" title="Turn off proof" aria-label="Turn off proof">${icon('x',14)}</button>`
  $('stage').append(chip)
  function activate(on) {
    switching?.abort()
    switching=null
    ctx.proof=on?{table:saved.table,gamut:saved.options.gamut,inputSpace:saved.options.inputSpace}:null
    $('proof-gamut-switch').disabled=false
    chip.hidden=!on
    opener.classList.toggle('active',on)
    opener.setAttribute('aria-pressed',on)
    if(on) {
      const name=saved.file.name.replace(/\.(icc|icm)$/i,'')
      const input=saved.options.inputSpace==='display-p3'?'P3':'sRGB'
      $('proof-settings').querySelector('span').textContent='Proof · '+input
      $('proof-settings').querySelector('small').textContent=name
      $('proof-settings').title='Soft proof · '+saved.file.name
      $('proof-gamut-switch').title=saved.options.display?'Pink · print only, cyan · display only, gold · both':'Highlight colors outside the print gamut'
      $('proof-gamut-switch').setAttribute('aria-pressed',!!ctx.proof.gamut)
    }
    ctx.draw()
  }
  // The proof follows the edited image even if presentation is currently
  // sRGB. Never display a table built for the previously selected photo.
  ctx.refreshProof=async()=>{
    if (!saved||chip.hidden) return
    const inputSpace=proofInput(ctx.workingP3,saved.options.delivery)
    if (saved.options.inputSpace===inputSpace) return activate(true)
    const options={...saved.options,inputSpace}
    switching?.abort()
    const controller=switching=new AbortController()
    ctx.proof=null
    $('proof-settings').querySelector('span').textContent='Preparing proof…'
    $('proof-gamut-switch').disabled=true
    ctx.draw()
    try {
      const result=saved.cache.get(inputSpace)??await simulate(saved.file,options,controller.signal)
      if (controller.signal.aborted) return
      saved.cache.set(inputSpace,result)
      saved={...saved,...result,options}
      activate(true)
    } catch (error) {
      if (controller.signal.aborted) return
      activate(false)
      notify(error.message,5500)
    }
  }
  $('proof-stop').onclick=()=>activate(false)
  $('proof-gamut-switch').onclick=()=>{
    saved.options.gamut=!saved.options.gamut
    activate(true)
  }
  $('proof-settings').onclick=opener.onclick=()=>{
    const initial=saved?.options??{intent:1,bpc:true}
    modal('Soft proof',`<form id="proof-form">
      <p class="hint">Check how a paper may render the edited photo. Use the lab’s ICC profile for your exact finish.</p>
      <input id="proof-file" type="file" accept=".icc,.icm" hidden>
      <button id="proof-choose" type="button" class="outline">${icon('folder',18)}<span></span></button>
      ${ctx.workingP3?'<label>Proof input<select id="proof-input"><option value="display-p3">Display P3 · Edited photo</option><option value="srgb">sRGB · Lab delivery</option></select></label>':
        '<div class="proof-input-line">Proof input <strong>sRGB</strong></div>'}
      <label>Rendering intent<select id="proof-intent">
        <option value="1">Relative colorimetric</option><option value="0">Perceptual</option>
      </select></label>
      <div class="proof-flags">
        <label><input id="proof-bpc" type="checkbox" ${checked(initial.bpc)}>Black point compensation</label>
        <label><input id="proof-paper" type="checkbox" ${checked(initial.paper)}>Simulate paper white</label>
        <label><input id="proof-gamut" type="checkbox" ${checked(initial.gamut)}>Gamut warning <i></i></label>
      </div>
      <details class="proof-monitor" ${initial.display?'open':''}>
        <summary>Check a monitor profile</summary>
        <p class="hint">Compare the selected proof input with a display ICC. Pink marks print limits, cyan marks display limits and gold marks both.</p>
        <input type="file" hidden id="proof-monitor-file" accept=".icc,.icm">
        <div class="row"><button id="proof-monitor-choose" class="outline" type="button"></button>
        <button id="proof-monitor-clear" type="button">Clear</button></div>
      </details>
      <div class="proof-flags proof-copy">
        <label><input id="proof-copy" type="checkbox">Create a print copy</label>
        <p class="hint">Adds an independent photo with the current edits to your library.</p>
      </div>
      <p class="hint">Preview only. Match the export color space to your lab’s instructions. ICC profiles stay in this tab.</p>
      ${ctx.proof?'<button type="button" id="proof-record" class="outline">Print check sheet · current proof</button>':''}
      <p role="alert" id="proof-error" class="error"></p>
      <div class="proof-actions">
        ${ctx.proof?'<button type="button" class="outline" id="proof-off">Turn off</button>':''}
        <button class="primary" id="proof-submit">Preview proof</button>
      </div>
    </form>`,'proof-dialog')
    const dialog=$('dialog'),form=$('proof-form'),input=$('proof-file')
    const submit=$('proof-submit'),choose=$('proof-choose'),error=$('proof-error')
    dialog.scrollTop=0
    const controller=new AbortController()
    dialog.addEventListener('close',()=>controller.abort(),{once:true})
    let file=saved?.file,display=initial.display
    const screen=$('proof-monitor-file'),monitor=$('proof-monitor-choose'),clear=$('proof-monitor-clear')
    monitor.onclick=()=>screen.click()
    screen.onchange=()=>{
      if(!screen.files[0]) return
      display=screen.files[0]
      $('proof-gamut').checked=true
      screen.value=''
      label()
    }
    clear.onclick=()=>{display=null;label()}
    function label(){
      choose.querySelector('span').textContent=file?.name||'Choose ICC profile'
      choose.title=file?.name||'Choose ICC or ICM file'
      submit.disabled=!file
      monitor.textContent=display?.name||'Choose display ICC'
      clear.hidden=!display
    }
    label()
    $('proof-intent').value=initial.intent
    if ($('proof-input')) $('proof-input').value=proofInput(ctx.workingP3,initial.delivery)
    const sheet=$('proof-record')
    if (sheet) {
      const syncSheet=()=>{
        const o=saved.options
        sheet.hidden=file!==saved.file||display!==o.display||$('proof-paper').checked!==o.paper||
          $('proof-bpc').checked!==o.bpc||+$('proof-intent').value!==o.intent||
          ($('proof-input')?.value??'srgb')!==o.inputSpace
      }
      form.addEventListener('change',syncSheet)
      clear.addEventListener('click',syncSheet)
      sheet.onclick=async()=>{
        try {
          const {openPrintCheck}=await import('./proof.sheet.js')
          if (!form.isConnected||!dialog.open||sheet.hidden||sheet.disabled) return
          controller.abort()
          openPrintCheck(ctx,saved,opener.onclick)
        } catch {
          error.textContent='Could not load the print check sheet.'
        }
      }
    }
    choose.onclick=()=>input.click()
    input.onchange=()=>{
      if(input.files[0]) file=input.files[0]
      error.textContent=''
      label()
    }
    if($('proof-off')) $('proof-off').onclick=()=>{activate(false);dialog.close()}
    form.onsubmit=async e=>{
      e.preventDefault()
      if(!file||submit.disabled) return
      const delivery=ctx.workingP3?$('proof-input').value==='srgb':!!initial.delivery
      const inputSpace=proofInput(ctx.workingP3,delivery)
      const options={display,delivery,inputSpace,intent:+$('proof-intent').value,bpc:$('proof-bpc').checked,
        paper:$('proof-paper').checked,gamut:$('proof-gamut').checked}
      const copy=$('proof-copy').checked
      const reuse=file===saved?.file&&['intent','bpc','paper','display'].every(key=>saved.options[key]===options[key])
      error.textContent=''
      for(const el of form.elements) el.disabled=true
      submit.textContent='Preparing proof…'
      try {
        const cache=reuse?saved.cache:new Map()
        const result=cache.get(inputSpace)??await simulate(file,options,controller.signal)
        if(!dialog.open||!form.isConnected) return
        if(copy) {
          submit.textContent='Creating copy…'
          await proofCopy(ctx)
        }
        if(controller.signal.aborted) return
        cache.set(inputSpace,result)
        saved={file,...result,options,cache}
        activate(true)
        if(form.isConnected) dialog.close()
        if(copy) notify('Print copy created.')
      } catch(e) {
        if(controller.signal.aborted) return
        error.textContent=e.message
        submit.textContent='Try again'
        for(const el of form.elements) el.disabled=false
      }
    }
  }
}
