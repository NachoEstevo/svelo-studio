import {removalDraft} from '../../lib/compose/removal.js'
import {canRetouch,previewRemoval} from '../../lib/compose/repair.js'
import {removalSubject} from '../../lib/compose/remove-subject.js'
import {shapeMask,combineMask,createMask,brush} from '../../lib/compose/selection.js'
import {prepare,discardUnused} from './media.js'
import {action} from './shell.js'
import {hasAlternateWindow} from '../../lib/subject-box.js'
import {notify} from '../shell.js'

const tools={object:'Object',lasso:'Lasso',add:'Add',erase:'Erase'}
const variations={natural:'Natural',detail:'Detail',soft:'Soft'}
const fills={smooth:'Smooth',texture:'Texture',generate:'Generate'}
const tab=(id,name,active)=>action('remove-'+id,name,'',name,active?'active':'')
const editing=s=>s.tool==='retouch'&&s.prefs.patchMode==='remove'
export const removing=s=>editing(s)&&canRetouch(s.doc)
export const paintingRemoval=s=>removing(s)&&!s.removal?.preview&&['add','erase'].includes(s.prefs.removeTool)

export function enterRemove(s){
  s.retouch.release()
  s.pickingSource=false
  Object.assign(s.prefs,{patchMode:'remove',removeTool:'object'})
}

export function removeHeader(s){
  const d=s.removal
  const confirm=d.preview?action('remove-apply','Apply removal on a separate layer','check','Apply','primary'):
    d.mask?action('remove-preview','Preview removal','eye','Preview','primary'):''
  return '<div class="cp-remove-actions">'+action('remove-cancel','Cancel removal (Esc)','','Cancel')+confirm+'</div>'
}

export function removePanel(s,range){
  const p=s.prefs,d=s.removal,tool=p.removeTool
  if(d?.preview)return `<div class="cp-row cp-compare">
      <div class="cp-tabs cp-brush-tabs" role="group" aria-label="Compare removal">
        ${action('remove-before','Before (C to compare)','','Before',d.before?'active':'')}
        ${action('remove-after','After (C to compare)','','After',d.before?'':'active')}
      </div>
      ${d.savedView?action('remove-inspect','Back to previous view','undo','Back','outline'):
        action('remove-inspect','Inspect removal at 100%','search','100%','outline')}
    </div>
    <div class="cp-tabs cp-brush-tabs" role="group" aria-label="Background fill">
      ${Object.entries(fills).map(([id,name])=>tab(id,name,d.fill===id)).join('')}
    </div>
    ${d.fill==='generate'?`<div class="cp-tabs cp-brush-tabs" role="group" aria-label="Generated variation">
      ${Object.entries(variations).map(([id,name])=>tab(id,name,d.variation===id)).join('')}
    </div>`:''}
    ${d.choice?.fill===d.fill?`<p role="status">Auto picked ${fills[d.fill]}. ${d.choice.reason}</p>`:''}
    ${action('remove-refine','Refine the removal selection','brush','Refine selection','outline')}
    <p>${d.fill==='generate'?'Generated on this device. Check patterns, edges and lettering before applying.':'Try Smooth for sky, Texture for foliage or Generate for a complex background.'} Apply adds a separate layer.</p>`
  const alternate=tool==='object'&&d?.prompt?.box&&(!d.prompt.square||d.canUndo)&&
    hasAlternateWindow(d.prompt.box,d.mask.width,d.mask.height)
  const touch=matchMedia('(pointer: coarse)').matches
  const hint=tool==='object'?(touch?'Tap':'Click')+' a small object or draw a box around it. A new box replaces the selection.':
    tool==='lasso'?'Draw around the object. Each loop adds to the selection.':
    tool==='erase'?'Brush over people or details to protect them, even inside the margin. '+(touch?'Tap Add to select more.':'Hold Alt or Option to add.'):
    'Paint over the object and its shadow. '+(touch?'Tap Erase to trim the selection.':'Hold Alt or Option to erase.')
  return `<div class="cp-tabs cp-brush-tabs cp-remove-tools">
      ${Object.entries(tools).map(([id,name])=>tab(id,name,tool===id)).join('')}
    </div>
    ${paintingRemoval(s)?range(p,'removeSize',2,240,' px',1,true):''}
    ${d?.mask?`<div class="cp-row cp-remove-key"><span>Selected</span>
      ${d.protection?'<span class="cp-shield">Protected</span>':''}
      ${action('remove-clear','Clear selection','reset','Clear')}</div>`:''}
    ${alternate?action('remove-alternate','Switch object selection','',d.prompt.square?'Use first selection':'Try another selection','outline'):''}
    <p aria-live="polite">${tool==='object'&&d?.prompt?.person?'Large selection narrowed to a person. Check the outline before previewing.':hint}</p>
    ${range(p,'removeMargin',0,32,' px',1,true)}
    ${d?.mask?action('remove-auto','Choose a fill from nearby detail and preview it','','Auto fill','outline'):''}
    <p>Margin covers faint edges.${d?.mask?' Auto fill reads the surroundings. Preview starts with Smooth.':''}</p>`
}

function mark(s,mask,prompt,protection){
  s.removal??=removalDraft()
  s.removal.mark(mask,prompt,protection)
  s.refresh()
}

function detect(s,point){
  const asset=s.layer.asset
  return s.run('Finding object',async signal=>{
    const prompt=point.box?{...point,removal:true}:point
    const {mask,person}=await removalSubject(s.sources.get(asset),asset,prompt,s.layer,s.prefs.removeMargin,signal)
    signal.throwIfAborted()
    mark(s,mask,point.box?{...point,person}:null)
  })
}

function preview(s,fill='smooth',variation=s.removal?.variation||'natural'){
  const d=s.removal
  if(!d?.mask)return
  if(fill==='auto')variation='natural'
  const key=mode=>mode==='generate'?mode+'-'+variation:mode
  if(d.preview&&d.fill===fill&&(fill!=='generate'||d.variation===variation)){
    d.before=false
    return s.refresh()
  }
  return s.run(fill==='generate'?'Generating on this device':'Reconstructing background',async signal=>{
    try{
      // Keep inactive fills compressed to switch fills without loading
      // and processing the entire RAW master on every comparison.
      const cache=d.fills??=new Map()
      let next=cache.get(key(fill)),choice=d.choice
      if(!next){
        const [blob,shield]=await Promise.all([d.encode(),d.encodeProtection()])
        signal.throwIfAborted()
        const result=await previewRemoval(s.doc,blob,s.prefs.removeMargin,signal,fill,variation,shield)
        next=result.doc
        if(result.choice){
          choice=result.choice
          fill=choice.fill
        }
      }
      // Crossing a preview budget threshold must not downsample the
      // original layers while comparing the two views.
      const layers=next.layers.filter(l=>l.asset&&!s.sources.has(l.asset))
      await prepare(s.sources,{...next,layers},signal)
      signal.throwIfAborted()
      cache.set(key(fill),next)
      d.choice=choice
      d.variation=variation
      d.preview=next
      d.fill=fill
      d.before=false
      s.refresh()
    }finally{
      discardUnused(s.sources,d.preview||s.doc)
    }
  })
}

// A fresh copy of Misty Forest, using the same detection and repair as
// a hand-drawn box. Let the photographer compare before committing.
export async function removeExample(s){
  s.command('remove-open')
  await detect(s,{box:[.39,.635,.08,.18]})
  if(s.removal?.mask)await preview(s,'generate')
}

function restoreView(s){
  const d=s.removal
  if(!d.savedView)return
  Object.assign(s.board.view,d.savedView)
  d.savedView=null
  s.board.layout()
}

function inspect(s){
  const d=s.removal,{view}=s.board
  if(d.savedView)restoreView(s)
  else{
    // The new patch is already in document coordinates, including layer transforms.
    const patch=d.preview.layers.find(l=>!s.doc.layers.some(base=>base.id===l.id))
    if(!patch)return
    d.savedView={...view}
    s.board.zoom(1/view.k,undefined,patch)
  }
  s.refresh()
}

function refine(s){
  restoreView(s)
  s.removal.preview=null
  s.removal.fills.clear()
  s.removal.choice=null
  s.removal.variation='natural'
  discardUnused(s.sources,s.doc)
  s.refresh()
}

function finish(s,apply){
  const d=s.removal
  if(!d||apply&&!d.preview)return
  restoreView(s)
  s.removal=null
  d.dispose()
  s.prefs.removeTool='object'
  if(apply)return s.change(d.preview,'Remove object')
  discardUnused(s.sources,s.doc)
  s.refresh()
}

export function removalCommand(s,cmd){
  const d=s.removal
  if(cmd==='remove-open'){
    if(s.focus)s.command('focus')
    enterRemove(s)
    return s.setTool('retouch')
  }
  const key=cmd.slice(7)
  if(key==='cancel')return finish(s,false)
  if(!removing(s))return
  if(d?.preview){
    if(Object.hasOwn(fills,key))return preview(s,key)
    if(d.fill==='generate'&&Object.hasOwn(variations,key))return preview(s,'generate',key)
    if(key==='inspect')return inspect(s)
    if(key==='apply')return s.run('Applying removal',async signal=>{
      await prepare(s.sources,d.preview,signal)
      finish(s,true)
    })
    if(key==='refine'||cmd==='undo')return refine(s)
    if(key==='before'||key==='after'){
      d.before=key==='before'
      s.refresh()
    }
    return
  }
  if(Object.hasOwn(tools,key)){
    s.prefs.removeTool=key
    return s.refresh()
  }
  if(key==='alternate'&&d?.prompt?.box){
    if(d.prompt.square)return removalCommand(s,'undo')
    return detect(s,{box:d.prompt.box,square:true})
  }
  if(key==='preview')return preview(s)
  if(key==='auto')return preview(s,'auto')
  if(key==='clear'&&d?.mask)return mark(s,null)
  if(d&&(cmd==='undo'||cmd==='redo')){
    return s.run('Restoring selection',async signal=>{
      const warning=await d.step(cmd,signal)
      s.refresh()
      if(warning)notify(warning)
    })
  }
}

export function removeGesture(s,first,screen,e,toLocal,trace){
  const d=s.removal,l=s.layer,tool=s.prefs.removeTool
  if(d?.preview)return
  const changed=()=>s.layer.id!==l.id||!removing(s)
  if(paintingRemoval(s)){
    const erase=(tool==='erase')!==e.altKey
    if(erase&&!d?.mask)return notify('Mark the object before erasing part of the selection.')
    const mask=d?.mask?combineMask(null,d.mask):createMask(l.width,l.height,false,true)
    const shield=d?.protection?combineMask(null,d.protection):erase?createMask(mask.width,mask.height,false,true):null
    const radius=s.prefs.removeSize*.5*mask.width/(l.width*l.scale*s.board.view.k)
    let last=first
    function draw(to){
      brush(mask,last,to,{radius,erase,hardness:1})
      if(shield)brush(shield,last,to,{radius,erase:!erase,hardness:1})
      last=to
      s.removeShield=shield
      s.removeBrush=mask
      s.board.paint()
    }
    draw(first)
    return {
      update:p=>draw(toLocal(p)),
      finish(cancel){
        s.removeShield=s.removeBrush=null
        if(cancel||changed()){
          mask.width=mask.height=0
          if(shield)shield.width=shield.height=0
          return
        }
        mark(s,mask,null,shield)
      }
    }
  }
  const path=[first],points=[screen],lasso=tool==='lasso'
  return {
    update(p,position){
      points.push(position)
      path.push(toLocal(p))
      trace(points,lasso?'lasso':'rectangle',l.rotation)
    },
    finish(cancel){
      if(cancel||changed())return
      if(lasso){
        if(points.length<3)return
        const drawn=shapeMask(l.width,l.height,'lasso',path)
        const shield=d?.protection?combineMask(d.protection,drawn,'subtract'):null
        return mark(s,d?.mask?combineMask(d.mask,drawn,'add'):drawn,null,shield)
      }
      const last=path.at(-1),end=points.at(-1)
      const x=Math.min(1,Math.max(0,last.x)),y=Math.min(1,Math.max(0,last.y))
      const box=[Math.min(first.x,x),Math.min(first.y,y),Math.abs(x-first.x),Math.abs(y-first.y)]
      const useBox=Math.hypot(end.x-screen.x,end.y-screen.y)>4&&box[2]>0&&box[3]>0
      return detect(s,useBox?{box}:first)
    }
  }
}
