import {isShown} from '../../lib/compose/document-layer.js'
import {$,notify} from '../shell.js'
import {findShortcut} from '../palette.js'
import {composeSearch} from './search.js'
import {keys} from './shell.js'
import {openProject} from './project.js'
import {placeImages} from './media.js'
import {bindContext} from './context.js'

export function bindInputs(s){
  const {root,signal}=s
  bindContext(s)
  let arrow
  function files(list){
    const files=Array.from(list)
    if(!files.length||s.busy||s.leaving)return
    if(s.removal)return notify('Apply or cancel the removal first.')
    // A pending transform owns a preview document. Import only after returning
    // to the committed stack so pointerup cannot overwrite the new layers.
    if(s.dragging)s.board.cancel()
    if(files.length===1&&/\.svelo-compose$/i.test(files[0].name))return openProject(s,files[0])
    return s.run('Placing photos',signal=>placeImages(s,files,signal))
  }
  for(const id of ['cp-images','cp-archive'])$(id).onchange=e=>{
    files(e.target.files)
    e.target.value=''
  }
  root.ondragover=e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault()
    root.classList.add('cp-dropping')
  }
  root.ondragleave=e=>{
    if(!root.contains(e.relatedTarget))root.classList.remove('cp-dropping')
  }
  root.ondrop=e=>{
    e.preventDefault()
    root.classList.remove('cp-dropping')
    if(!$('dialog').open)files(e.dataTransfer.files)
  }
  root.onclick=e=>{
    const cmd=e.target.closest('[data-cmd]')?.dataset.cmd
    if(cmd)s.command(cmd)
  }
  window.addEventListener('paste',e=>{
    if($('dialog').open||s.busy||e.target.matches('input,textarea'))return
    if(e.clipboardData.files.length){
      e.preventDefault()
      files(e.clipboardData.files)
    }
  },{signal})
  // The first stroke can still be encoding before autosave has a revision.
  window.addEventListener('beforeunload',e=>{
    const pending=s.tool==='retouch'&&s.prefs.patchMode==='remove'&&(s.busy||s.dragging)
    if(s.paintQueue||s.removal||pending){e.preventDefault();e.returnValue=true}
  },{signal})
  window.addEventListener('keydown',e=>{
    // A customizable select focuses each option while its picker is open.
    if(s.leaving||$('dialog').open||e.target.matches('option'))return
    if(e.key==='Escape'&&s.picker.active){
      e.preventDefault()
      return s.picker.stop()
    }
    const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey
    const actions={s:'save',e:'export',z:e.shiftKey?'redo':'undo',y:'redo'}
    if(s.busy){
      if(e.key==='Escape'){
        if(s.dragging)s.board.cancel()
        else s.abort?.()
      }else if(s.paintQueue&&!e.altKey){
        const next=mod?actions[key]:e.shiftKey&&key==='c'?'develop':null
        if(next){
          e.preventDefault()
          if(!s.dragging&&!e.repeat)s.afterPaint??=next
        }
      }
      return
    }
    if(s.dragging){
      if(e.key==='Escape')s.board.cancel()
      return
    }
    if(s.removal&&!mod&&!e.altKey){
      if(s.removal.preview&&key==='c'&&!e.shiftKey&&!e.target.matches('input,textarea,select')){
        e.preventDefault()
        if(!e.repeat)s.command(s.removal.before?'remove-after':'remove-before')
        return
      }
      if(key==='escape'||key==='enter'&&!e.target.matches('button,summary')){
        e.preventDefault()
        if(!e.repeat)s.command(key==='escape'?(s.removal.preview?'remove-refine':'remove-cancel'):
          s.removal.preview?'remove-apply':'remove-preview')
        return
      }
      if(key.startsWith('arrow')&&!e.target.matches('input,select')){
        e.preventDefault()
        return
      }
    }
    const typing=e.target.matches('input,textarea,select')
    if(typing){
      if(key==='escape'||mod&&key==='enter'){
        e.preventDefault()
        $('cp-board').focus({preventScroll:true})
      }
      const history=(key==='z'||key==='y')&&e.target.matches('select,input:is([type=range],[type=color],[type=checkbox])')
      if(!mod||(!history&&!['s','e','o'].includes(key)))return
    }
    if(findShortcut(e)){
      if(s.removal)return e.preventDefault()
      s.picker.stop()
      return composeSearch(s)
    }
    if(!mod&&!e.altKey&&key===' '){
      if(e.target.matches('button,summary'))return
      e.preventDefault()
      s.board.hand(true)
      return
    }
    if(!mod&&!e.altKey&&key.startsWith('arrow')){
      if(s.layer.locked||!isShown(s.layer)||s.layer.type==='adjustment')return
      const delta=e.shiftKey?10:1
      const {x,y}=s.layer
      const shift={arrowleft:{x:x-delta},arrowright:{x:x+delta},arrowup:{y:y-delta},arrowdown:{y:y+delta}}
      if(shift[key]){
        e.preventDefault()
        s.patch(shift[key],'Nudge layer',arrow??={})
      }
      return
    }
    if(!mod&&!e.altKey&&key==='i'){
      e.preventDefault()
      return s.command('sample-'+($('cp-inspector').querySelector('[data-field=color]')?'color':'paintColor'))
    }
    if(!mod&&['brush','paint','retouch'].includes(s.tool)&&['[',']'].includes(key)){
      e.preventDefault()
      s.board.cursor.resize(key==='['?-4:4)
      return
    }
    if(!mod&&!e.altKey&&s.tool==='retouch'&&(key==='q'||key==='escape')&&!s.focus){
      e.preventDefault()
      if(!e.repeat)s.command(s.pickingSource&&key==='escape'?'patch-source':'move')
      return
    }
    const shortcuts=mod?{...actions,j:'copy',o:'open',g:'group'}:
      {...keys,e:'eraser','0':'fit','1':'actual',f:'focus','+':'plus','=':'plus','-':'minus',o:'overlay',delete:'delete',
        backspace:'delete','?':'help',escape:s.focus?'focus':'move',c:e.shiftKey?'develop':null}
    if(Object.hasOwn(shortcuts,key)&&shortcuts[key]&&!e.altKey){
      e.preventDefault()
      if(!e.repeat||['plus','minus','undo','redo'].includes(shortcuts[key]))s.command(shortcuts[key])
    }
  },{signal})
  const release=e=>{
    if(e.type==='blur'||e.key.startsWith('Arrow'))arrow=null
    if(e.type==='blur'||e.key===' ')s.board.hand(false)
  }
  window.addEventListener('keyup',release,{signal})
  window.addEventListener('blur',release,{signal})
}
