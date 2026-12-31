import {$,escape,modal,notify} from '../shell.js'
import {activeLayer,createHistory,createDocument,updateLayer,openComposition} from '../../lib/compose/document.js'
import {removalCommand,removeExample} from './remove.js'
import {retouchSession} from '../../lib/compose/retouch.js'
import {quickRaw} from './progressive.js'
import {autoSave} from './save.js'
import {prepare,discardUnused,developedLayer} from './media.js'
import {createBoard} from './board.js'
import {inspector,bindInspector} from './inspector.js'
import {shell,busyBar,isSelection,supportsMask} from './shell.js'
import {bindLayers,stack} from './layers.js'
import {command} from './commands.js'
import {bindInputs} from './inputs.js'
import {colorPicker} from './picker.js'
import {openProject,saveProject} from './project.js'

const mode=()=>document.querySelector('#compose')
function status(label,error=''){
  const el=$('cp-status')
  el.textContent=label
  el.classList.toggle('cp-error',!!error)
  el.title=error
  const compact=$('cp-mobile-state')
  compact.textContent=label==='From Develop'?'':label
  compact.classList.toggle('cp-error',!!error)
}

// An operation gets exclusive access to the current revision until it settles.
// Keep cancel outside the inert workspace, even while developing a large RAW.
async function run(s,label,task){
  if(s.busy)return
  s.busy=true
  const controller=new AbortController()
  const bar=$('cp-busy'),stop=$('cp-stop'),text=bar.querySelector('span')
  text.textContent=label
  bar.classList.toggle('cp-painting',!!s.paintQueue)
  bar.hidden=false
  s.root.inert=true
  stop.disabled=false
  stop.onclick=s.abort=()=>{
    controller.abort()
    stop.disabled=true
    text.textContent='Stopping…'
  }
  const progress=f=>{if(!controller.signal.aborted)text.textContent=label+' '+Math.round(f*100)+'%'}
  try{
    return await task(controller.signal,progress)
  }catch(error){
    if(!controller.signal.aborted)notify(error.message||'This operation failed.',6000)
  }finally{
    stop.onclick=s.abort=null
    s.root.inert=false
    bar.hidden=true
    bar.classList.remove('cp-painting')
    s.busy=false
  }
}

function workspace(ctx,root,signal){
  const sources=new Map()
  const s={
    root,ctx,sources,signal,sections:{},tool:'move',snap:true,
    retouch:retouchSession(signal),
    prefs:{removeMargin:3,removeSize:32,removeTool:'object',
      patchMode:'auto',patchLine:false,patchSize:12,patchFeather:24,patchOpacity:100,patchMatch:85,patchSnap:false,
      erase:true,radius:46,hardness:80,flow:100,tolerance:16,contiguous:true,kind:'subject',combine:'replace',edge:3,
      shape:'rectangle',paintSize:22,paintColor:'#89dfd4',paintOpacity:100,paintErase:false},
    get doc(){return s.transformPreview||s.history.current},
    get layer(){return activeLayer(s.doc)},
    get activeTool(){
      if(s.tool==='brush'&&s.maskEraser||s.tool==='paint'&&s.prefs.paintErase)return 'eraser'
      return s.tool
    },
    stack:()=>stack(s),
    pane(layers=false){
      root.classList.toggle('cp-show-stack',layers)
      $('cp-properties-tab').setAttribute('aria-pressed',!layers)
      $('cp-stack-tab').setAttribute('aria-pressed',layers)
    },
    run:(label,task)=>run(s,label,task),
    command(id){
      if(s.busy||s.dragging)return
      if(id.startsWith('remove-')&&id!=='remove-mask'||s.removal&&['undo','redo'].includes(id)){
        return removalCommand(s,id)
      }
      if(s.removal&&!['fit','actual','plus','minus','properties','help'].includes(id)){
        return notify('Apply or cancel the removal first.')
      }
      if(id.startsWith('sample-'))return s.picker.start(id.slice(7))
      if(s.picker.active)s.picker.stop()
      try{return command(s,id)}catch(error){notify(error.message)}
    },
    setTool(tool){
      s.pane()
      s.maskEraser=tool==='eraser'
      if(s.maskEraser)tool='brush'
      if(tool!==s.tool&&!isSelection(tool))s.overlay=false
      s.tool=tool
      s.board.hand(false)
      s.refresh()
    },
    refresh(){
      if(s.picker.active)s.picker.stop()
      s.board.cursor.dismiss()
      if(isSelection(s.tool)&&!supportsMask(s.layer,s.tool))s.tool='move'
      if(s.tool==='paint'&&!s.layer.paint)s.tool='move'
      const retouchLayer=s.tool==='retouch'?s.layer.id:null
      if(s.retouchLayer!==retouchLayer){
        s.pickingSource=false
        s.samplePin=null
        s.retouch.release()
        s.retouchLayer=retouchLayer
      }
      if(!s.layer.mask)s.overlay=false
      for(const btn of root.querySelectorAll('.cp-rail button,[data-cmd="snap"],[data-cmd="focus"]')){
        const key=btn.dataset.cmd
        const active=key==='snap'?s.snap:key==='focus'?s.focus:key===s.activeTool
        btn.classList.toggle('active',!!active)
        if(!['help','fill','text','image'].includes(key))btn.setAttribute('aria-pressed',!!active)
      }
      const history=s.removal||s.history
      root.querySelector('[data-cmd="undo"]').disabled=!(s.removal?.preview||history.canUndo)
      root.querySelector('[data-cmd="redo"]').disabled=!!s.removal?.preview||!history.canRedo
      $('cp-stack').inert=!!s.removal
      $('cp-stack-tab').disabled=!!s.removal
      root.classList.toggle('cp-removing',!!s.removal)
      if(s.removal){
        s.focus=false
        root.classList.remove('cp-focus')
        s.pane()
      }
      inspector(s)
      s.board.cursor.sync()
      stack(s)
      s.board.paint()
    },
    change(next,label,group,live=false){
      if(next===s.doc)return
      const id=s.doc.activeId,added=next.layers.length>s.doc.layers.length
      s.history.commit(next,label,group)
      s.saver.enqueue(s.doc)
      if(live){
        root.querySelector('[data-cmd="undo"]').disabled=false
        root.querySelector('[data-cmd="redo"]').disabled=true
        s.board.paint()
      }else{
        if(id!==s.doc.activeId){
          s.overlay=false
          if(added)s.pane()
        }
        discardUnused(sources,next)
        s.refresh()
      }
    },
    patch(changes,label,group,live){
      s.change(updateLayer(s.doc,s.doc.activeId,changes),label,group,live)
    },
    async load(next,label,signal,move=true){
      try{
        await prepare(sources,next,signal)
        if(move){s.tool='move';s.overlay=false}
        s.change(next,label)
      }finally{discardUnused(sources,s.doc)}
    },
    step(direction){
      if(direction==='undo'?!s.history.canUndo:!s.history.canRedo)return
      return s.run('Restoring layers',async signal=>{
        const last=s.doc,next=s.history[direction]()
        try{await prepare(sources,next,signal)}
        catch(error){
          s.history[direction==='undo'?'redo':'undo']()
          discardUnused(sources,last)
          throw error
        }
        s.saver.enqueue(next)
        discardUnused(sources,next)
        if(next.width!==last.width||next.height!==last.height)s.board.fit()
        s.refresh()
      })
    }
  }
  return s
}

function handleExit(s,resolve){
  function recover(){
    const attempted=s.downloadAttempt===s.doc
    const message=attempted?'Check that your .svelo-compose file finished downloading before leaving.':
      'Download your composition to keep these changes. Your original photo stays in Develop.'
    modal(attempted?'Check your downloads':'Save your composition',`
      <p class="error">${escape(s.saver.failed?.message||'Could not save these layers locally.')}</p>
      <p>${message}</p>
      <div class="cp-project-actions">
        <button class="outline" id="cp-keep-editing" autofocus>Keep editing</button>
        <button class="${attempted?'outline':'primary'}" id="cp-keep-copy">${attempted?'Download again':'Save composition'}</button>
        ${attempted?'<button class="primary" id="cp-confirm-copy">I have my copy. Leave</button>':
          '<button class="danger" id="cp-discard">Leave without saving</button>'}
      </div>`,'cp-modal')
    $('cp-keep-editing').onclick=()=>$('dialog').close()
    $('cp-keep-copy').onclick=async()=>{
      $('dialog').close()
      if(await saveProject(s))recover()
    }
    $(attempted?'cp-confirm-copy':'cp-discard').onclick=()=>{$('dialog').close();resolve()}
  }
  s.leave=async()=>{
    if(s.leaving)return
    s.leaving=true
    s.root.inert=true
    if(await s.saver.flush())return resolve()
    s.root.inert=false
    s.leaving=false
    recover()
  }
}

export async function openCompose(ctx,file){
  if(mode())return
  const lifecycle=new AbortController()
  const root=document.createElement('div')
  root.id='compose'
  root.setAttribute('aria-label','Compose')
  root.setAttribute('role','region')
  root.innerHTML=shell(ctx.photo.name)
  document.body.append(root)
  root.insertAdjacentHTML('afterend',busyBar())
  const s=workspace(ctx,root,lifecycle.signal)
  const openRemoval=file==='remove-open'||file==='remove-quick'
  try{
    const ready=await s.run('Opening composition',async(signal,progress)=>{
      let warning=''
      try{s.storage=await openComposition(ctx.photo.id,ctx.library.hasStoredPhoto)}
      catch(error){warning=error.message}
      signal.throwIfAborted()
      let doc=s.storage?.doc
      if(!doc){
        if(!file||openRemoval)doc=await quickRaw(s,signal)
        doc??=createDocument(await developedLayer(ctx,ctx.photo,signal,progress))
      }
      await Promise.all([document.fonts.ready,prepare(s.sources,doc,signal)])
      s.history=createHistory(doc)
      let state,percent=null
      function show(...args){
        if(s.signal.aborted)return
        if(args.length)state=args
        if(percent===null||state[1])status(...state)
        else status('RAW · '+Math.min(99,Math.round(percent*100))+'%')
      }
      s.progress=f=>{percent=f;show()}
      s.saver=autoSave(s.storage,show,s.signal)
      if(warning)notify('Local storage unavailable. Download a separate composition. '+warning,7500)
      show(warning?'Temporary':s.storage?.doc?'Saved locally':'From Develop',warning)
      s.board=createBoard(s)
      s.picker=colorPicker(s)
      bindInspector(s)
      bindLayers(s)
      bindInputs(s)
      s.refresh()
      s.board.fit()
      return true
    })
    if(!ready)return
    const closed=new Promise(resolve=>handleExit(s,resolve))
    $('cp-board').focus({preventScroll:true})
    s.beginRaw?.()
    s.beginRaw=null
    if(file instanceof Blob)openProject(s,file)
    if(file==='title')s.command('title-example')
    if(file==='type')s.command('type-example')
    if(file==='remove')removeExample(s)
    if(openRemoval){
      s.command(file)
      if(s.storage?.doc)notify('Opened your saved composition. Check the photo layer before removing an object.')
      $('cp-retouch-photo')?.focus({preventScroll:true})
    }
    if(file==='cutout')s.command('cutout-example')
    await closed
  }finally{
    lifecycle.abort()
    // The shared dialog outlives this session. Its controls can retain the
    // whole document, including the undo stack, even after the dialog closes.
    const dialog=$('dialog')
    if(!dialog.open&&dialog.classList.contains('cp-modal')){
      dialog.replaceChildren()
      dialog.className=''
      dialog.onclick=null
    }
    s.renderer?.dispose()
    discardUnused(s.sources)
    root.remove()
    $('cp-busy')?.remove()
    await s.storage?.close()
  }
}
