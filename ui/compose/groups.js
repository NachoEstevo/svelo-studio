import {$,escape,modal,notify} from '../shell.js'
import {icon} from '../icons.js'
import {options,blendOptions} from './shell.js'
import {clipping} from '../../lib/compose/document.js'
import {groupLayers,groupRange,groupInfo,editGroup,moveGroup,copyGroup} from '../../lib/compose/groups.js'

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

function settings(s,id){
  const {doc}=s
  const {folder,low,high,canCopy,up,down}=groupInfo(doc,id)
  modal('Edit group',`<form id="cp-group">
    <label>Name<input id="cp-group-name" required maxlength="256" value="${escape(folder.name)}"></label>
    <label>Blend<select id="cp-group-blend">${blendOptions}</select></label>
    <label>Opacity %<input type="number" id="cp-group-opacity" required min="0" max="100" step="any" value="${folder.opacity*100}"></label>
    <p class="hint">${high-low+1} layer${high===low?'':'s'} · Opacity and blend apply to the whole group.</p>
    <div class="cp-group-moves">
      <button value="up" aria-label="Move group up" title="Move group up" ${up?'':'disabled'}>${icon('up',16)}</button>
      <button value="down" aria-label="Move group down" title="Move group down" ${down?'':'disabled'}>${icon('down',16)}</button>
      <button value="copy" ${canCopy?'':'disabled'}>Duplicate</button>
      <button value="split">Ungroup</button>
    </div>
    <button class="primary" value="apply">Apply</button></form>`,'cp-modal')
  $('cp-group-blend').value=folder.blend
  const form=$('cp-group')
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
      const next=editGroup(doc,id,{name:$('cp-group-name').value.trim()||folder.name,
        opacity:$('cp-group-opacity').valueAsNumber/100,blend:$('cp-group-blend').value})
      if(op==='copy')return apply(s,copyGroup(next,id),'Duplicate group')
      if(op==='up'||op==='down')return apply(s,moveGroup(next,id,op),'Move group')
      apply(s,next,'Edit group')
    }catch(error){notify(error.message)}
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
    <button title="Edit group" aria-label="Edit group ${name}">${icon('folder',16)}<span>${name}</span>${folder.opacity<1?Math.round(folder.opacity*100)+'%':''}</button>`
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
