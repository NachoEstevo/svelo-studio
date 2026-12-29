import {patchCommand} from './retouch.js'
import {isShown} from '../../lib/compose/document-layer.js'
import {sourceDialog} from './linked.js'
import {groupDialog} from './groups.js'
import {$,modal,escape,notify,modKey} from '../shell.js'
import {action,isSelection,toolNames,supportsMask} from './shell.js'
import {addLayer,addBackdrop,createLayer,removeLayer,duplicateLayer,moveLayer,
  convertSmartText,detachSmartText,clipping,toggleClip,clipToNewBase,replaceClippedPhoto,clippedPhoto} from '../../lib/compose/document.js'
import {layerBounds} from '../../render/compose/index.js'
import {developedLayer,newImage} from './media.js'
import {behindDialog,maskCommand,selectAt,textLayer} from './masks.js'
import {addPaint} from './paint.js'
import {exportDialog} from './output.js'
import {projectDialog,renameDialog,resizeDialog,saveProject} from './project.js'

function placePhoto(s,photo,replace=false){
  const file=photo instanceof File
  return s.run(file?'Opening photo':'Developing photo',async(signal,progress)=>{
    const layer=file?await newImage(photo,photo.name,s.doc):await developedLayer(s.ctx,photo,signal,progress,s.doc)
    signal.throwIfAborted()
    const next=replace?replaceClippedPhoto(s.doc,layer):addLayer(s.doc,layer)
    await s.load(next,replace?'Replace photo':'Place from library',signal)
  })
}
function library(s,replace=false){
  const photos=s.ctx.library.photos
  modal('Place from library',`<div class="cp-library">${photos.map((p,i)=>`<button type="button" data-photo="${i}">
    <img loading="lazy" src="${escape(p.thumb)}" alt=""><span>${escape(p.name)}</span></button>`).join('')}</div>`,'cp-modal cp-library-modal')
  $('dialog').querySelector('.cp-library').onclick=e=>{
    const el=e.target.closest('button')
    if(!el)return
    $('dialog').close()
    placePhoto(s,photos[+el.dataset.photo],replace)
  }
}

function replaceFromFile(s){
  const input=$('cp-replacement'),id=clippedPhoto(s.doc)?.id
  input.onchange=()=>{
    const file=input.files[0]
    input.value=''
    if(file&&id&&id===clippedPhoto(s.doc)?.id&&!s.signal.aborted&&!s.leaving)placePhoto(s,file,true)
  }
  input.click()
}

function place(s,mode){
  const replace=mode==='replace-photo',all=mode==='add'
  const items=[['image','Choose image…','image'],['library','Place from library','grid'],['developed','Latest edit from Develop','edit']]
  if(all)items.push(['text','Text','type'],['new-paint','Paint','paint'],['fill','Color fill','fill'],['adjustment','Adjustment','edit'])
  modal(all?'Add a layer':replace?'Replace photo':'Place photo',`<div id="cp-add-menu">${items.map(([cmd,title,glyph])=>action(cmd,title,glyph,title)).join('')}</div>`,'cp-modal')
  $('cp-add-menu').onclick=e=>{
    const cmd=e.target.closest('[data-cmd]')?.dataset.cmd
    if(!cmd)return
    $('dialog').close()
    if(cmd==='image')replace?replaceFromFile(s):$('cp-images').click()
    else if(cmd==='library')library(s,replace)
    else if(cmd==='developed')placePhoto(s,s.ctx.photo,replace)
    else s.command(cmd)
  }
}

function photoType(s,example=false){
  const {doc}=s
  modal('Photo in text',`<form id="cp-photo-type">
    <p class="hint">The photo will show through the letters. You can move the photo and edit the text separately.</p>
    <label>Text<input id="cp-type-label" required maxlength="100" value="WILD"></label>
    <label>Background<select id="cp-type-bg">
      <option value="">${doc.layers.length===1?'Transparent':'Keep layers below'}</option>
      <option value="#f5f1e8">Paper</option><option value="#16171a">Charcoal</option>
    </select></label>
    <button class="primary">Create clipping mask</button></form>`,'cp-modal')
  if(doc.layers.length===1)$('cp-type-bg').value='#f5f1e8'
  $('cp-type-label').select()
  $('cp-photo-type').onsubmit=e=>{
    e.preventDefault()
    const value=$('cp-type-label').value.trim(),color=$('cp-type-bg').value
    if(!value)return
    try{
      const {width,height}=doc
      const type=textLayer(doc,value,{weight:950,tracking:-width*.003,inkBounds:true})
      const bounds=layerBounds(type)
      const scale=Math.max(.001,Math.min(1024,width*.9/bounds.width,height*.8/bounds.height))
      const background=color?createLayer('fill',{name:'Background',width,height,color}):null
      const next=clipToNewBase(doc,createLayer('text',{...type,scale}),background)
      $('dialog').close()
      s.tool='move'
      s.change(next,'Photo in text')
    }catch(error){notify(error.message)}
  }
  if(example)$('cp-photo-type').requestSubmit()
}

function help(){
  const shortcuts=[
    ['Find tools',modKey+' K'],['Group layers',modKey+' G'],
    ['Develop / Compose','Shift C'],['Move / Pan','V / H'],['Pan temporarily','Hold Space'],
    ['Zoom / Fit','+ − / 0'],['Focus mode','F'],['Add text','T'],['Sample a color','I'],
    ['Object / Color selection','W / A'],['Shapes, lasso & gradients','L'],['Mask brush / Paint','B / P'],
    ['Retouch','Q'],['Set Heal or Clone source','Alt/Option + click'],
    ['Eraser','E'],['Resize brush or eraser','Alt/Option + scroll · [ ]'],['Reverse brush','Alt/Option + drag'],
    ['Zoom with any tool',modKey+' + scroll'],['Layer actions','Right click · Shift F10'],
    ['Show selection','O'],['Move layer','Arrows · Shift for 10 px'],
    ['Disable snapping','Hold Alt'],['Rotate in 15° steps','Hold Shift'],
    ['Duplicate layer',modKey+' J'],['Undo / Redo',modKey+' Z / Shift '+modKey+' Z'],
    ['Open / Save composition',modKey+' O / S'],['Export image',modKey+' E']
  ]
  modal('Compose shortcuts',shortcuts.map(([name,key])=>`<div class="values">${name}<span>${key}</span></div>`).join('')+
    '<p><a href="/guide/compose/" target="_blank" rel="noopener">Read the layer guide ↗</a></p>')
}

export function command(s,cmd){
  const {doc,layer:l}=s
  if(cmd==='overlay'&&l.mask&&l.visible&&!l.locked){
    if(s.focus){
      s.command('focus')
      if(s.overlay)return
    }
    if(!isSelection(s.tool))s.setTool('brush')
  }
  if(s.focus&&(['retouch','text','edit-text','smart-text','paint','brush','eraser','reveal-brush','shape','subject','wand','fill','adjustment','new-paint'].includes(cmd)))s.command('focus')
  if(cmd.startsWith('patch-'))return patchCommand(s,cmd.slice(6))
  if(Object.hasOwn(toolNames,cmd)){
    if(isSelection(cmd)&&!supportsMask(l,cmd))return notify('Select a photo layer first.')
    if(cmd==='subject')s.prefs.kind='subject'
    if(cmd==='paint'){
      s.prefs.paintErase=false
      if(!l.paint)return s.command('new-paint')
    }
    return s.setTool(cmd)
  }
  if(cmd.startsWith('align-'))return s.patch({align:cmd.slice(6)},'Text alignment')
  switch(cmd){
    case 'heal-selection':
      if(!isSelection(s.tool))s.setTool('brush')
      return maskCommand(s,cmd)
    case 'edit-text':
      if(l.type!=='text'||l.locked||!isShown(l))return notify('Select a visible, unlocked text layer.')
      s.command('move')
      s.pane()
      $('cp-text').focus({preventScroll:true})
      return $('cp-text').select()
    case 'smart-text':
      if(l.locked||l.type!=='text'||l.smartId)return
      s.pane()
      s.tool='move'
      return s.change(convertSmartText(doc),'Convert to Smart Text')
    case 'detach-text':return s.change(detachSmartText(doc),'Make text independent')
    case 'eraser':case 'reveal-brush':
      if(l.locked||!isShown(l)||!supportsMask(l,'brush'))return notify('Choose a visible, unlocked layer first.')
      s.overlay=false
      if(l.paint&&cmd==='eraser'){
        s.prefs.paintErase=true
        return s.setTool('paint')
      }
      s.prefs.erase=cmd==='eraser'
      return s.setTool(cmd==='eraser'?'eraser':'brush')
    case 'group':return groupDialog(s)
    case 'properties':return s.pane()
    case 'layers':s.pane(true);return s.stack()
    case 'develop':return s.leave()
    case 'file':return projectDialog(s)
    case 'save':return saveProject(s)
    case 'open':return $('cp-archive').click()
    case 'rename':return renameDialog(s)
    case 'size':return resizeDialog(s)
    case 'export':return exportDialog(s)
    case 'help':return help()
    case 'undo':case 'redo':return s.step(cmd)
    case 'add':case 'image':case 'replace-photo':return place(s,cmd)
    case 'source':return sourceDialog(s)
    case 'developed':return placePhoto(s,s.ctx.photo)
    case 'behind':return behindDialog(s)
    case 'photo-type':return photoType(s)
    case 'type-example':return photoType(s,true)
    case 'clip':return s.change(toggleClip(doc),clipping(doc).linked?'Release clipping mask':'Clip to layer below')
    case 'title-example':return behindDialog(s,true)
    case 'cutout-example':
      s.prefs.kind='people'
      s.setTool('subject')
      return selectAt(s)?.then(()=>{
        if(s.layer.mask)s.command('backdrop')
      })
    case 'backdrop':{
      const next=addBackdrop(doc)
      if(next===doc)return
      s.tool='move'
      return s.change(next,'Add color backdrop')
    }
    case 'text':
      s.tool='move'
      s.change(addLayer(doc,textLayer(doc,'Text',{inkBounds:true})),'Add text')
      return s.command('edit-text')
    case 'fill':
      s.tool='move'
      return s.change(addLayer(doc,createLayer('fill',{width:doc.width,height:doc.height,color:'#294a4c'})),'Add fill')
    case 'adjustment':
      s.tool='move'
      return s.change(addLayer(doc,createLayer('adjustment',{width:doc.width,height:doc.height})),'Add adjustment')
    case 'new-paint':return addPaint(s)
    case 'paint-on':case 'paint-off':
      s.prefs.paintErase=cmd==='paint-off'
      return s.refresh()
    case 'lock':return s.patch({locked:!l.locked},l.locked?'Unlock layer':'Lock layer')
    case 'hide':return s.patch({visible:false},'Hide layer')
    case 'show':return s.patch({visible:true},'Show layer')
    case 'mask':return s.setTool(l.mask?'brush':l.type==='image'?'subject':'shape')
    case 'gradient':s.prefs.shape='linear';return s.setTool('shape')
    case 'copy':return s.change(duplicateLayer(doc,l.id),'Duplicate layer')
    case 'delete':
      if(clipping(doc).anchor)return notify('Release the clipping mask first.')
      return s.change(removeLayer(doc,l.id),'Delete layer')
    case 'up':case 'down':{
      const {first,last}=clipping(doc)
      return s.change(moveLayer(doc,l.id,cmd==='up'?last+1:first-1),'Reorder layers')
    }
    case 'center':return s.patch({x:doc.width/2,y:doc.height/2},'Center layer')
    case 'fit-layer':case 'cover':{
      const box=layerBounds(l)
      const scale=(cmd==='cover'?Math.max:Math.min)(doc.width/box.width,doc.height/box.height)
      return s.patch({scale:Math.max(.001,Math.min(1024,scale)),x:doc.width/2,y:doc.height/2,rotation:0},'Fit layer')
    }
    case 'flipX':case 'flipY':return s.patch({[cmd]:!l[cmd]},'Flip layer')
    case 'rotate':return s.patch({rotation:(l.rotation+90)%360},'Rotate layer')
    case 'neutral':return s.patch({brightness:0,contrast:0,saturation:0,blur:0},'Reset adjustments')
    case 'reset-style':return s.patch({style:null},'Reset style')
    case 'fit':return s.board.fit()
    case 'actual':return s.board.zoom(1/s.board.view.k)
    case 'plus':case 'minus':return s.board.zoom(cmd==='plus'?1.25:.8)
    case 'focus':
      s.focus=!s.focus
      s.root.classList.toggle('cp-focus',s.focus)
      return s.refresh()
    case 'snap':
      s.snap=!s.snap
      return s.refresh()
    default:return maskCommand(s,cmd)
  }
}
