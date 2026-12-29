import {$,escape,modKey} from '../shell.js'
import {icon} from '../icons.js'
import {clipping,isShown,maxLayers} from '../../lib/compose/document.js'
import {canRetouch,canRepair} from '../../lib/compose/repair.js'
import {supportsMask} from './shell.js'
import {pick} from './layers.js'

function actions(s){
  const {layer,doc}=s
  const {locked,visible,mask,smartId}=layer
  const {linked}=clipping(doc)
  const blocked=locked||!isShown(layer)
  const brush=blocked||!supportsMask(layer,'brush')
  const stack=$('cp-stack')
  const item=(id,label,glyph,disabled=false,hint='')=>{
    // Shared stack actions already account for clip anchors, locked pairs,
    // stack order and the last remaining layer.
    const inactive=disabled||stack.querySelector('[data-cmd="'+id+'"]')?.disabled
    return `<button role="menuitem" tabindex="-1" type="button" data-action="${id}" ${inactive?'disabled':''}>
      ${icon(glyph,16)}${label}${hint?`<small aria-hidden="true">${hint}</small>`:''}</button>`
  }
  const text=layer.type==='text'?
    item('edit-text','Edit text','type',blocked)+
    (smartId?item('detach-text','Make independent','layers',blocked):
      item('smart-text','Convert to Smart Text','link',blocked)):''
  const visibility=visible?item('hide','Hide layer','hide'):item('show','Show layer','eye')
  const copy=smartId?'Duplicate linked text':'Duplicate layer'
  return `<div class="cp-context-title" aria-hidden="true">${escape(layer.name)}</div>
    ${text}
    ${canRetouch(doc)?item('remove-open','Remove object','subject'):''}
    ${item('eraser',layer.paint?'Erase paint':'Erase with mask','eraser',brush,'E')}
    ${mask?item('reveal-brush','Restore with brush','brush',brush):''}
    ${item('brush','Mask brush','mask',brush,'B')}
    ${canRepair(doc)?item('heal-selection','Heal selection','repair'):layer.type==='image'&&!layer.paint?item('retouch','Retouch photo','repair',blocked,'Q'):''}
    <hr role="separator">
    ${item('rename','Rename…','rename')}
    ${item('copy',copy,'copy',doc.layers.length+(linked?2:1)>maxLayers,modKey+' J')}
    ${item('clip',linked?'Release clipping mask':'Clip to layer below','clipTo')}
    ${item('up','Move up','up')}${item('down','Move down','down')}
    <hr role="separator">
    ${visibility}${item('lock',locked?'Unlock layer':'Lock layer',locked?'unlock':'lock')}
    ${item('delete','Delete layer','trash',false,'Del')}`
}

export function bindContext(s){
  const {root,signal}=s
  const board=$('cp-board')
  let menu,trigger
  function close(restore=false){
    if(!menu)return
    menu.remove()
    menu=null
    trigger?.setAttribute('aria-expanded','false')
    if(restore)(trigger?.isConnected?trigger:board).focus({preventScroll:true})
    trigger=null
  }
  function open(e,anchor){
    e.preventDefault()
    const row=anchor.closest('.cp-layer')
    const toggle=trigger&&e.type==='click'&&trigger===anchor
    close()
    if(toggle||s.removal||s.busy||s.dragging||s.leaving||$('dialog').open)return
    if(s.picker.active)s.picker.stop()
    if(row)pick(s,row.dataset.layer)
    trigger=row?root.querySelector('.cp-current [data-op=more]'):null
    trigger?.setAttribute('aria-expanded','true')
    menu=document.createElement('div')
    menu.id='cp-context'
    menu.setAttribute('role','menu')
    menu.setAttribute('aria-label','Actions for '+s.layer.name)
    menu.innerHTML=actions(s)
    root.append(menu)
    const rect=(trigger||board).getBoundingClientRect()
    const pointer=e.type==='contextmenu'&&(e.clientX||e.clientY)
    const x=pointer?e.clientX:trigger?rect.left:rect.left+rect.width/2
    const y=pointer?e.clientY:rect.top+rect.height/2
    const left=x+menu.offsetWidth+10>innerWidth?x-menu.offsetWidth-4:x+4
    menu.style.left=Math.max(8,Math.min(left,innerWidth-menu.offsetWidth-8))+'px'
    menu.style.top=Math.max(8,Math.min(y-8,innerHeight-menu.offsetHeight-8))+'px'
    const id=s.layer.id
    menu.onclick=event=>{
      const button=event.target.closest('button:enabled')
      if(!button)return
      close(true)
      if(s.layer.id===id)s.command(button.dataset.action)
    }
    const enabled=Array.from(menu.querySelectorAll('button:enabled'))
    menu.onkeydown=event=>{
      const key=event.key
      // Let workspace save, undo and other command shortcuts reach inputs.js.
      if((event.metaKey||event.ctrlKey)&&key.length===1&&key.toLowerCase()!=='j')return close(true)
      event.stopPropagation()
      const shortcut=event.metaKey||event.ctrlKey?{j:'copy'}:{e:'eraser',b:'brush',delete:'delete'}
      const cmd=shortcut[key.toLowerCase()]
      if(cmd&&!event.altKey){
        event.preventDefault()
        if(!event.repeat)menu.querySelector('[data-action="'+cmd+'"]:enabled')?.click()
        return
      }
      if(key==='Tab'||key==='Escape'){
        if(key==='Escape')event.preventDefault()
        return close(true)
      }
      if(key==='Enter'||key===' ')return
      const index=enabled.indexOf(document.activeElement),last=enabled.length-1
      const next={Home:0,End:last,ArrowDown:index===last?0:index+1,ArrowUp:index===0?last:index-1}
      if(Object.hasOwn(next,key)){
        event.preventDefault()
        enabled[next[key]].focus()
      }
    }
    enabled[0].focus({preventScroll:true})
  }
  root.addEventListener('contextmenu',e=>{
    const target=e.target.closest('.cp-layer,#cp-board')
    if(target)open(e,target)
    else if(menu?.contains(e.target))e.preventDefault()
  })
  root.addEventListener('click',e=>{
    const more=e.target.closest('[data-op=more]')
    if(more)open(e,more)
  })
  window.addEventListener('keydown',e=>{
    if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return
    // Rebuilding the stack after a selection can leave focus on the body.
    const target=e.target===document.body?board:e.target.closest('.cp-layer,#cp-board')
    if(target&&!$('dialog').open)open(e,target)
  },{signal})
  window.addEventListener('pointerdown',e=>{
    const canvas=e.target.closest('#cp-board')
    // Keep macOS Control-click out of the primary pen/brush path.
    if(canvas&&modKey==='⌘'&&e.ctrlKey&&e.button===0)e.stopPropagation()
    if(!menu||menu.contains(e.target)||trigger?.contains(e.target))return
    close()
    // Dismissing over the canvas must never paint a dot or move a layer.
    if(canvas&&e.button===0)e.stopPropagation()
  },{signal,capture:true})
  root.addEventListener('focusin',e=>{
    if(menu&&!menu.contains(e.target)&&e.target!==trigger)close()
  })
  window.addEventListener('blur',()=>close(),{signal})
  window.addEventListener('resize',()=>close(),{signal})
}
