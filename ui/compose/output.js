import {linearPreview} from './linear-preview.js'
import {saveToFolder} from '../../lib/folder-output.js'
import {exportBase} from '../../lib/project-batch.js'
import {isolateLayer} from '../../lib/compose/document.js'
import {outputLimit,outputSize} from '../../render/compose/output.js'
import {deepLimit,exportDeep} from '../../render/compose/deep.js'
import {createCompositor} from '../../render/compose/index.js'
import {destination,download,pickDestination} from '../dialogs.js'
import {escape,modal} from '../shell.js'
import {discardUnused,prepare} from './media.js'

function fields(name,edge,isolated){
  const sizes=[3840,2560,2048,1920,1350,1080].filter(n=>n<edge)
  return `<form id="cp-out">
    <div class="export-options">
      <div class="export-preview">
        <canvas class="cp-out-swatch" width="180" height="128" aria-label="Export preview"></canvas>
        <div><strong id="cp-out-size"></strong><span id="cp-out-space" class="hint"></span></div>
      </div>
      ${isolated?`<label>Include<select name="scope">
        <option value="all">Visible layers</option>
        <option value="selected">${isolated.layers.length>1?'Clipping pair':'Selected layer'} only</option>
      </select></label>`:''}
      <label>Filename<div class="cp-out-name">
        <input name="filename" required maxlength="54" spellcheck="false" value="${escape(name)}">
        <span id="cp-out-ext"></span>
      </div></label>
      <div class="cp-out-pair">
        <label>Format<select name="format">
          <option value="png">PNG</option><option value="png16">PNG 16-bit</option><option value="jpeg">JPEG</option>
        </select></label>
        <label>Size<select name="edge">
          <option value="0">Full resolution</option>
          ${sizes.map(size=>`<option value="${size}">${size} px long edge</option>`).join('')}
          <option value="-1">Custom</option>
        </select></label>
      </div>
      <div hidden id="cp-out-deep">
        <label>Color space<select name="colorSpace">
          <option value="srgb">sRGB</option><option value="display-p3">Display P3</option>
        </select></label>
        <p class="hint">Linear blending can look different from the stage. 8-bit layers keep their original precision.</p>
        <button id="cp-linear" class="outline" type="button">Compare linear preview</button>
      </div>
      <label hidden>Long edge in pixels
        <input type="number" name="pixels" min="1" max="${edge}" value="${Math.min(1600,edge)}" required>
      </label>
      <div hidden id="cp-out-jpeg">
        <label><span class="quality">Quality <span id="cp-out-quality"></span></span>
          <input type="range" name="quality" min="1" max="100" value="94">
        </label>
        <label>Background<div class="cp-out-color">
          <input type="color" name="matte" value="#ffffff"><span id="cp-out-hex"></span>
        </div></label>
      </div>
      ${destination('cp-out-destination','Download')}
    </div>
    <p class="error" id="cp-out-error" role="alert"></p>
    <div class="cp-out-actions">
      <button type="button" class="outline" id="cp-out-develop" aria-describedby="cp-out-help">Send to Develop</button>
      <button type="submit" class="primary" id="cp-out-save">Download</button>
    </div>
    <p id="cp-out-help" class="hint">Send to Develop adds a flattened copy to your library. Your layers stay editable in Compose.</p>
  </form>`
}

function preview(doc,sources,target){
  // The stage can show the unmasked original while inspecting a selection.
  // Render a small copy of the saved stack independently of that overlay.
  const scale=Math.min(target.width/doc.width,target.height/doc.height)
  const width=Math.max(1,Math.round(doc.width*scale)),height=Math.max(1,Math.round(doc.height*scale))
  const thumbnail=createCompositor(target)
  try{thumbnail.draw(doc,sources,{width,height})}
  finally{thumbnail.dispose()}
}

async function deliver(s,doc,options,signal,onProgress){
  const {name,folder,develop}=options
  let blob
  if(options.bitDepth===16)blob=await exportDeep(doc,{...options,signal,onProgress})
  else{
    const sources=new Map()
    try{
      await prepare(sources,doc,signal,true,options.maxEdge)
      blob=await s.renderer.exportImage(doc,sources,{...options,signal,onProgress})
    }finally{discardUnused(sources)}
  }
  signal.throwIfAborted()
  if(develop){
    const photo=await s.ctx.library.add(new File([blob],name,{type:blob.type}),false)
    s.ctx.gallery()
    if(s.ctx.library.status(photo)==='temporary'){
      s.ctx.notify('This copy is temporary. Download it before closing the studio.',7000)
    }else s.ctx.notify(name+' added to your library.')
    return
  }
  const saved=folder?await saveToFolder(folder,name,blob,signal):name
  if(!folder)download(blob,name)
  s.ctx.notify(saved+' · '+(blob.size/1048576).toFixed(2)+' MB')
}

export function exportDialog(s){
  const doc=s.doc,edge=Math.max(doc.width,doc.height)
  const isolated=isolateLayer(doc)
  const stem=s.ctx.photo.name.replace(/\.[^.]+$/,'').slice(0,45)
  const basename=exportBase(stem+'-Compose')
  const layerName=exportBase(stem+'-Layer')
  modal('Export composition',fields(basename,edge,isolated),'cp-modal export-dialog')
  const form=document.getElementById('cp-out'),dialog=form.closest('dialog')
  const find=id=>form.querySelector('#cp-out-'+id)
  const controls=form.elements
  const {filename,format,pixels,quality,matte,colorSpace}=controls
  const send=find('develop'),save=find('save'),error=find('error')
  const folder=()=>find('destination')?.value==='folder'
  const longEdge=()=>controls.edge.value==='-1'?Number(pixels.value):Number(controls.edge.value)
  const thumbnail=form.querySelector('canvas')
  let output
  function update(){
    const next=controls.scope?.value==='selected'?isolated:doc
    if(next!==output){
      if(filename.value===basename||filename.value===layerName)filename.value=next===doc?basename:layerName
      preview(next,s.sources,thumbnail)
      output=next
    }
    const {width,height}=outputSize(doc,longEdge())
    const jpeg=format.value==='jpeg',deep=format.value==='png16'
    const custom=controls.edge.value==='-1'
    pixels.disabled=pixels.closest('label').hidden=!custom
    find('size').textContent=width+' × '+height+' px'
    find('space').textContent=deep?colorSpace.selectedOptions[0].textContent+' · 16-bit · Alpha':
      jpeg?'sRGB · 8-bit · Flattened':'sRGB · 8-bit · Alpha'
    find('ext').textContent=jpeg?'.jpg':'.png'
    find('jpeg').hidden=!jpeg
    find('deep').hidden=!deep
    find('quality').textContent=quality.value+'%'
    find('hex').textContent=matte.value.toUpperCase()
    thumbnail.style.background=jpeg?matte.value:''
    save.textContent=folder()?'Choose folder…':'Download'
    error.textContent=deep?deepLimit(output,longEdge()):outputLimit('image/'+format.value,width,height)
    save.disabled=send.disabled=form.querySelector('#cp-linear').disabled=!!error.textContent
  }
  form.querySelector('#cp-linear').onclick=()=>{
    if(form.reportValidity())linearPreview(form,output,s.sources,{maxEdge:longEdge(),colorSpace:colorSpace.value})
  }
  form.oninput=update
  update()
  send.onclick=()=>{if(form.reportValidity())submit(true)}
  form.onsubmit=event=>{
    event.preventDefault()
    submit(false)
  }
  async function submit(develop){
    const selected=output
    const deep=format.value==='png16'
    const base=filename.value.trim().replace(/\.(?:jpe?g|png)$/i,'')
    const options={
      type:deep?'image/png':'image/'+format.value,quality:Number(quality.value)/100,maxEdge:longEdge(),matte:matte.value,
      bitDepth:deep?16:8,colorSpace:deep?colorSpace.value:'srgb',
      name:exportBase(base||(selected===doc?basename:layerName))+find('ext').textContent,develop
    }
    if(!develop&&folder()){
      save.disabled=send.disabled=true
      try{options.folder=await pickDestination()}
      catch(e){
        update()
        if(e.name!=='AbortError')error.textContent=e.message
        return
      }
      if(!form.isConnected||!dialog.open)return
    }
    dialog.close()
    await s.run(develop?'Adding to library…':'Exporting…',(signal,progress)=>deliver(s,selected,options,signal,progress))
  }
}
