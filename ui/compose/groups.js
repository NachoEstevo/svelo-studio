import {$,escape,modal,notify} from '../shell.js'
import {icon} from '../icons.js'
import {groupDrag} from './group-drag.js'
import {options,blendOptions} from './shell.js'
import {clipping} from '../../lib/compose/document.js'
import {createCompositor,layerBounds} from '../../render/compose/index.js'
import {groupGeometry,transformGroup,groupLayers,groupRange,groupInfo,editGroup,moveGroup,copyGroup} from '../../lib/compose/groups.js'

function apply(s,next,label){
  $('dialog').close()
  s.change(next,label)
  s.pane(true)
}

export function groupDialog(s){
  const {doc}=s
  const {first,last}=clipping(doc)
  const other=doc.layers[first-1]||doc.layers[last+1]||s.layer
  const items=doc.layers.map((l,i)=>[l.id,`${i+1} · ${l.name}`]).reverse()
  modal('Group layers',`<form id="cp-group">
    <label>Name<input id="cp-group-name" required maxlength="256" value="Group"></label>
    <label>From<select id="cp-group-from">${options(items,doc.activeId)}</select></label>
    <label>Through<select id="cp-group-to">${options(items,other.id)}</select></label>
    <p id="cp-group-count" class="hint" aria-live="polite"></p>
    <button class="primary">Create group</button></form>`,'cp-modal')
  const form=$('cp-group'),from=$('cp-group-from'),to=$('cp-group-to')
  form.onchange=()=>{
    const {low,high,allowed}=groupRange(doc,from.value,to.value)
    form.querySelector('button').disabled=!allowed
    $('cp-group-count').textContent=allowed?
      `${high-low+1} layer${low===high?'':'s'}. Clipping pairs stay together. Adjustments only affect layers inside the group.`:
      'Use at most four nested groups.'
  }
  form.onchange()
  form.onsubmit=e=>{
    e.preventDefault()
    try{
      const next=groupLayers(doc,from.value,to.value,$('cp-group-name').value.trim()||'Group')
      apply(s,next,'Group layers')
    }catch(error){notify(error.message)}
  }
  $('cp-group-name').select()
}

function field(id,label,value,limits=''){
  return `<label>${label}<input type="number" id="cp-group-${id}" required step="any" value="${+value.toFixed(3)}" data-exact="${value}" ${limits}></label>`
}

function settings(s,id){
  const {doc}=s
  const {folder,low,high,canCopy,up,down}=groupInfo(doc,id)
  const box=groupGeometry(doc,id,layerBounds)
  const mask=folder.mask||{x:box.x,y:box.y,width:box.width*.8,height:box.height*.8,rotation:0,feather:.2}
  modal('Edit group',`<form id="cp-group">
    <div class="cp-group-view">
      <canvas id="cp-group-preview" aria-label="Composition preview"></canvas>
      <span id="cp-group-drag" class="hint"></span>
      <div id="cp-group-target" role="group" aria-label="Drag in preview" hidden>
        <button type="button">Move group</button><button type="button">Move mask</button>
      </div>
    </div>
    <div class="cp-group-body">
    <div class="cp-group-main">
      <label>Name<input id="cp-group-name" required maxlength="256" value="${escape(folder.name)}"></label>
      <div class="cp-group-grid">
        <label>Blend<select id="cp-group-blend">${blendOptions}</select></label>
        ${field('opacity','Opacity %',folder.opacity*100,'min="0" max="100"')}
      </div>
      <div class="cp-group-moves">
        <button value="up" aria-label="Move group up" title="Move group up" ${up?'':'disabled'}>${icon('up',16)}</button>
        <button value="down" aria-label="Move group down" title="Move group down" ${down?'':'disabled'}>${icon('down',16)}</button>
        <button value="copy" ${canCopy?'':'disabled'}>Duplicate</button>
        <button value="split">Ungroup</button>
      </div>
    </div>
    <div class="cp-group-main">
      <strong>Transform · ${high-low+1} layer${high===low?'':'s'}</strong>
      ${box.blocked?`<p class="hint">${box.blocked}</p>`:`<div class="cp-group-grid">
        ${field('dx','Move X (px)',0)}${field('dy','Move Y (px)',0)}
        ${field('scale','Scale %',100,'min="0.001"')}${field('rotation','Rotate °',0,'min="-36000" max="36000"')}
      </div>`}
      <label>Group mask<select id="cp-group-mask">${options([['','None'],['ellipse','Ellipse'],['rectangle','Rectangle']],mask.shape||'')}</select></label>
      <div id="cp-group-shape" class="cp-group-grid">
        ${field('x','Center X (px)',mask.x)}${field('y','Center Y (px)',mask.y)}
        ${field('width','Width (px)',mask.width,'min="0.001"')}${field('height','Height (px)',mask.height,'min="0.001"')}
        ${field('angle','Mask angle °',mask.rotation,'min="-36000" max="36000"')}
        ${field('feather','Feather %',mask.feather*100,'min="0" max="100"')}
        <label class="cp-group-invert"><input type="checkbox" id="cp-group-invert" ${mask.invert?'checked':''}>Invert</label>
      </div>
      <p class="hint" id="cp-group-note">The mask moves with the group.</p>
    </div>
    <p class="error" role="status" id="cp-group-error"></p>
    <button class="primary" value="apply">Apply</button></div></form>`,'cp-modal cp-group-edit')
  $('cp-group-blend').value=folder.blend
  const form=$('cp-group'),shape=$('cp-group-mask')
  // Keep imported fractional geometry exact until its field is edited.
  function value(key){
    const input=$('cp-group-'+key)
    return input.value===input.defaultValue?Number(input.dataset.exact):input.valueAsNumber
  }
  function draft(){
    const mask=shape.value?{
      shape:shape.value,x:value('x'),y:value('y'),width:value('width'),height:value('height'),
      rotation:value('angle'),feather:shape.value==='ellipse'?value('feather')/100:0,invert:$('cp-group-invert').checked
    }:null
    const next=editGroup(doc,id,{name:$('cp-group-name').value.trim()||folder.name,
      opacity:value('opacity')/100,blend:$('cp-group-blend').value,mask})
    return box.blocked?next:transformGroup(next,id,{
      dx:value('dx'),dy:value('dy'),scale:value('scale')/100,rotation:value('rotation')
    },layerBounds)
  }
  const preview=createCompositor($('cp-group-preview'),{colorSpace:s.renderer.colorSpace})
  const scale=Math.min(600/doc.width,420/doc.height)
  const size={width:Math.max(1,Math.round(doc.width*scale)),height:Math.max(1,Math.round(doc.height*scale))}
  let frame
  const syncDrag=groupDrag(form,doc,value,!!box.blocked)
  form.oninput=()=>{
    syncDrag()
    const fields=$('cp-group-shape')
    fields.hidden=$('cp-group-note').hidden=!shape.value
    for(const el of fields.querySelectorAll('input'))el.disabled=fields.hidden
    $('cp-group-feather').disabled=shape.value!=='ellipse'
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      $('cp-group-error').textContent=''
      if(!form.checkValidity())return
      try{preview.draw(draft(),s.sources,size)}
      catch(error){$('cp-group-error').textContent=error.message}
    })
  }
  $('dialog').addEventListener('close',()=>{
    cancelAnimationFrame(frame)
    preview.dispose()
  },{once:true})
  form.oninput()
  // Keep Enter inside an input mapped to Apply, even when Move is enabled.
  form.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){
      e.preventDefault()
      form.requestSubmit(form.querySelector('.primary'))
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    try{
      const op=e.submitter?.value
      if(op==='split')return apply(s,editGroup(doc,id,null),'Ungroup layers')
      const next=draft()
      if(op==='copy')return apply(s,copyGroup(next,id),'Duplicate group')
      if(op==='up'||op==='down')return apply(s,moveGroup(next,id,op),'Move group')
      apply(s,next,'Edit group')
    }catch(error){$('cp-group-error').textContent=error.message}
  }
}

export function groupRow(s,folder,depth,collapsed){
  const el=document.createElement('div')
  const name=escape(folder.name)
  el.className='cp-folder'
  el.setAttribute('role','listitem')
  el.style.paddingLeft=(9+depth*9)+'px'
  el.innerHTML=`<button aria-label="${folder.visible?'Hide':'Show'} group ${name}">${icon(folder.visible?'eye':'hide',16)}</button>
    <button aria-label="${collapsed?'Expand':'Collapse'} ${name}" aria-expanded="${!collapsed}">${icon(collapsed?'right':'down',14)}</button>
    <button title="Edit group" aria-label="Edit group ${name}">${icon('folder',16)}<span>${name}</span>${folder.mask?icon('mask',15):''}${folder.opacity<1?Math.round(folder.opacity*100)+'%':''}</button>`
  const [toggle,fold,edit]=el.children
  toggle.onclick=()=>s.change(editGroup(s.doc,folder.id,{visible:!folder.visible}),folder.visible?'Hide group':'Show group')
  fold.onclick=()=>{
    if(collapsed)s.collapsed.delete(folder.id)
    else s.collapsed.add(folder.id)
    s.stack()
  }
  edit.onclick=()=>settings(s,folder.id)
  return el
}
