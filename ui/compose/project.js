import {savePsd} from './psd.js'
import {$,escape,modal,notify} from '../shell.js'
import {button,icon} from '../icons.js'
import {download} from '../dialogs.js'
import {exportBase} from '../../lib/project-batch.js'
import {createDocument,packComposition,readComposition,resizeDocument,updateLayer} from '../../lib/compose/document.js'
import {developedLayer} from './media.js'
import {blankPaint} from './paint.js'

const presets=[
  ['Square',1080,1080],['Portrait',1080,1350],['Story',1080,1920],['Landscape',1920,1080],
  ['UHD',3840,2160],['A4 at 300 ppi',2480,3508],['Letter at 300 ppi',2550,3300]
]
const anchors=['Top left','Top center','Top right','Middle left','Center','Middle right','Bottom left','Bottom center','Bottom right']
const dimensions=(w,h)=>w+' × '+h+' px'
const summary=doc=>dimensions(doc.width,doc.height)+' · '+doc.layers.length+(doc.layers.length===1?' layer':' layers')
const close=()=>$('dialog').close()

export async function saveProject(s) {
  const doc=s.doc
  const name=exportBase(s.ctx.photo.name.replace(/\.[^.]+$/,''))+'.svelo-compose'
  let started=false
  await s.run('Saving composition…',async(signal,onProgress)=>{
    const blob=await packComposition(doc,{signal,onProgress})
    signal.throwIfAborted()
    download(blob,name)
    // A download link cannot report cancellation or a blocked download.
    // Remember which revision was requested, never treat it as saved.
    s.downloadAttempt=doc
    started=true
    notify(name+' · '+(blob.size/1048576).toFixed(2)+' MiB')
  })
  return started
}

export function openProject(s,file) {
  if(!file)return
  async function open(){
    await s.run('Opening composition…',async(signal,report)=>{
      const doc=await readComposition(file,{signal,reuse:s.doc,onProgress:f=>report(f*.8)})
      signal.throwIfAborted()
      await s.load(doc,'Open composition',signal)
      s.board.fit()
      report(1)
    })
  }
  if(!s.storage?.doc&&!s.history.canUndo&&!s.history.canRedo&&s.doc.layers.length===1&&!s.saver?.dirty)return open()
  modal('Replace current layers?',`<p>Open <strong>${escape(file.name||'this composition')}</strong> in place of the current ${summary(s.doc)} composition?</p>
    <p>The original photo and Develop edits will stay intact. You can undo this change before leaving Compose.</p>
    <div class="cp-confirm">
      <button id="cp-keep" class="outline" autofocus>Cancel</button>
      <button id="cp-replace" class="primary">Replace layers</button>
    </div>`,'cp-modal')
  $('cp-keep').onclick=close
  $('cp-replace').onclick=()=>{close();open()}
}

export function projectDialog(s) {
  modal('Composition',`<p class="cp-file-summary">${summary(s.doc)}</p>
    <div class="cp-project-actions">
      ${button('cp-save-project','Save composition','save','Save composition','primary')}
      ${button('cp-open-project','Open composition','folder','Open composition','outline')}
    </div>
    <p class="hint">A .svelo-compose file keeps layers, masks, hidden pixels and metadata in placed images. Save a Develop project separately for the original and edits. Undo history stays here.</p>
    <div class="cp-project-actions">
      ${button('cp-save-psd','Export layered PSD','export','Export layered PSD','outline')}
    </div>
    <p class="hint">Visible layers only · 8-bit sRGB. Text, effects and masks become pixels. Each group or clipping pair becomes one layer. Adjustments merge with the layers below.</p>
    <div class="cp-project-tools">
      ${button('cp-change-size','Canvas size','crop','Canvas size')}
      ${button('cp-from-develop','Add latest edit from Develop','plus','Add latest edit from Develop')}
      ${button('cp-start-over','Start over…','reset','Start over…')}
    </div>`,'cp-modal')
  $('cp-save-project').onclick=()=>{close();saveProject(s)}
  $('cp-open-project').onclick=()=>{close();$('cp-archive').click()}
  $('cp-save-psd').onclick=()=>{close();savePsd(s)}
  $('cp-change-size').onclick=()=>resizeDialog(s)
  $('cp-from-develop').onclick=()=>{close();s.command('developed')}
  $('cp-start-over').onclick=()=>resizeDialog(s,true)
}

export function renameDialog(s) {
  const layer=s.layer
  modal('Rename layer',`<form id="cp-rename-form">
    <label>Layer name<input type="text" id="cp-rename" required maxlength="256" autocomplete="off"></label>
    <button class="primary" type="submit">Rename</button></form>`,'cp-modal')
  const input=$('cp-rename')
  input.value=layer.name
  input.focus()
  input.select()
  input.oninput=()=>input.setCustomValidity('')
  $('cp-rename-form').onsubmit=e=>{
    e.preventDefault()
    const name=input.value.trim()
    if(!name){input.setCustomValidity('Enter a layer name.');input.reportValidity();return}
    close()
    if(name!==layer.name)s.change(updateLayer(s.doc,layer.id,{name}),'Rename layer')
  }
}

function preview(doc,w,h,x,y) {
  const dx=(w-doc.width)*x,dy=(h-doc.height)*y
  const box=[Math.min(0,dx),Math.min(0,dy),Math.max(doc.width,w),Math.max(doc.height,h)]
  const svg=$('cp-canvas-preview')
  svg.setAttribute('viewBox',box.join(' '))
  // The old canvas may be larger in one axis and smaller in the other.
  svg.innerHTML=`<rect x="${dx}" y="${dy}" width="${doc.width}" height="${doc.height}"/>
    <rect width="${w}" height="${h}"/>`
}

function startOver(s,develop,width,height) {
  const label=develop?'Current Develop edit':'Blank canvas'
  return s.run(develop?'Developing photo':'Creating canvas',async(signal,progress)=>{
    let layer
    if(develop){
      layer=await developedLayer(s.ctx,s.ctx.photo,signal,progress)
    }else layer=await blankPaint(width,height,signal)
    signal.throwIfAborted()
    await s.load(createDocument(layer),label,signal)
    if(!develop)s.prefs.paintErase=false
    s.setTool(develop?'move':'paint')
    s.board.fit()
  })
}

function startOptions(s) {
  const n=s.doc.layers.length
  return `<div class="cp-start-message">
    <p>Replace ${n===1?'the current layer':n+' layers'} and any masks? Your original photo and Develop edits stay intact. You can undo before leaving Compose.</p>
    <button type="button" id="cp-save-first">${icon('save',16)}Save a copy first</button>
  </div>
  <div class="cp-start-options" role="radiogroup" aria-label="Start with">
    <label><input type="radio" name="source" id="cp-blank" checked>Blank canvas</label>
    <label><input type="radio" name="source" id="cp-develop">Current Develop edit</label>
  </div>`
}

export function resizeDialog(s,restart=false) {
  const doc=s.doc
  const field=(name,value)=>`<label>${name} (px)<input id="cp-${name.toLowerCase()}" type="number"
    inputmode="numeric" required min="1" max="16384" step="1" value="${value}"></label>`
  modal(restart?'Start over?':'Canvas size',`<form id="cp-size-form">
    ${restart?startOptions(s):''}
    <div id="cp-size-fields">
      <label>Preset<select id="cp-preset">
        <option value="">Custom</option>
        ${presets.map(([label,w,h],i)=>`<option value="${i}">${label} · ${dimensions(w,h)}</option>`).join('')}
      </select></label>
      <div class="cp-dimensions">
        ${field('Width',doc.width)}
        <button type="button" id="cp-swap" title="Swap width and height" aria-label="Swap width and height">${icon('swap')}</button>
        ${field('Height',doc.height)}
      </div>
    </div>
    ${restart?'<p class="hint" id="cp-start-hint"></p>':`<div class="cp-size-visual">
      <div><span>Anchor</span><div class="cp-anchors" role="radiogroup" aria-label="Anchor">
        ${anchors.map((name,i)=>`<button type="button" role="radio" aria-label="${name}" title="${name}" data-anchor="${i}"></button>`).join('')}
      </div></div>
      <div><span id="cp-size-note"></span>
        <svg id="cp-canvas-preview" role="img" aria-label="New canvas in accent color, previous bounds in gray"></svg>
      </div>
    </div>
    <p class="hint">The anchor stays fixed. Resizing changes the canvas and keeps every layer at its original scale.</p>`}
    <p class="error" id="cp-size-error" role="alert"></p>
    ${restart?`<div class="cp-confirm">
      <button type="button" class="outline" id="cp-cancel-start">Cancel</button>
      <button class="primary" id="cp-apply-size">Replace layers</button>
    </div>`:'<button class="primary" id="cp-apply-size">Resize canvas</button>'}
  </form>`,'cp-modal')
  const form=$('cp-size-form'),buttons=Array.from(form.querySelectorAll('[data-anchor]'))
  const width=$('cp-width'),height=$('cp-height'),preset=$('cp-preset')
  let anchor=4
  function update(){
    const w=width.valueAsNumber,h=height.valueAsNumber
    const develop=restart&&$('cp-develop').checked
    if(restart){
      $('cp-size-fields').hidden=width.disabled=height.disabled=develop
      $('cp-start-hint').textContent=develop?'Start with a new rendering of this photo, including the latest crop and edits.':
        'Start with one transparent paint layer.'
    }
    const index=presets.findIndex(([,a,b])=>a===w&&b===h)
    preset.value=index<0?'':String(index)
    const valid=develop||width.validity.valid&&height.validity.valid&&w*h<=100000000
    $('cp-size-error').textContent=valid?'':'Use up to 16,384 px per side and 100 megapixels in total.'
    $('cp-apply-size').disabled=!valid||!restart&&w===doc.width&&h===doc.height
    if(restart)return
    $('cp-size-note').textContent=valid?dimensions(w,h):'Preview'
    $('cp-canvas-preview').style.visibility=valid?'visible':'hidden'
    if(valid)preview(doc,w,h,anchor%3/2,Math.floor(anchor/3)/2)
    buttons.forEach((b,i)=>{
      b.setAttribute('aria-checked',String(i===anchor))
      b.tabIndex=i===anchor?0:-1
    })
  }
  if(restart){
    $('cp-cancel-start').onclick=close
    $('cp-blank').onchange=$('cp-develop').onchange=update
    $('cp-save-first').onclick=async()=>{
      close()
      const saved=await saveProject(s)
      if(!form.isConnected||s.signal?.aborted||$('dialog').open)return
      if(saved)$('cp-save-first').textContent='Download another copy'
      $('dialog').showModal()
    }
  }
  for(const [i,b] of buttons.entries()){
    b.onclick=()=>{anchor=i;update()}
    b.onkeydown=e=>{
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3}[e.key]
      if(!step)return
      e.preventDefault()
      anchor=(i+step+9)%9
      update()
      buttons[anchor].focus()
    }
  }
  width.oninput=height.oninput=update
  preset.onchange=()=>{
    if(preset.value===''){width.focus();width.select();return}
    const [,w,h]=presets[Number(preset.value)]
    width.value=w
    height.value=h
    update()
  }
  $('cp-swap').onclick=()=>{
    const w=width.value
    width.value=height.value
    height.value=w
    update()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if($('cp-apply-size').disabled)return
    if(restart){
      const develop=$('cp-develop').checked
      close()
      return startOver(s,develop,width.valueAsNumber,height.valueAsNumber)
    }
    let next
    try{next=resizeDocument(doc,width.valueAsNumber,height.valueAsNumber,anchor%3/2,Math.floor(anchor/3)/2)}
    catch(error){$('cp-size-error').textContent=error.message;return}
    close()
    s.change(next,'Canvas size')
    s.board.fit()
  }
  update()
}
