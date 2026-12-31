import {enterRemove,removePanel} from './remove.js'
import {$,modKey,notify} from '../shell.js'
import {simplifyPath} from '../../lib/patch.js'
import {action,options} from './shell.js'
import {canRepair,canRetouch} from '../../lib/compose/repair.js'
import {maxLayers,selectLayer} from '../../lib/compose/document.js'

const modes={auto:'Patch',heal:'Heal',clone:'Clone',remove:'Remove'}
const alt=modKey==='⌘'?'Option':'Alt'
const clamp=x=>Math.max(0,Math.min(1,x))
const tab=(id,name,active)=>action('patch-'+id,name,'',name,active?'active':'')
const hint='Choose a visible, unlocked photo with Normal blend, 100% opacity and no blur, clipping or mask.'

function choosePhoto(s){
  const {doc,layer}=s
  const photos=doc.layers.filter(l=>canRetouch(selectLayer(doc,l.id))).reverse()
  const picker=photos.length?`<select id="cp-retouch-photo" aria-label="Retouch photo">
    <option value="">Choose a photo…</option>${options(photos.map(l=>[l.id,l.name]))}</select>`:''
  if(canRepair(doc))return `<p>Heal a small selection on a new layer. This restores the full photo and removes the selection mask.</p>
    ${action('heal-selection','Heal selection','repair','Heal selection','outline')}
    ${action('brush','Refine this selection','mask','Edit mask')+picker}`
  const message=layer.repairOf?'Choose the original photo to keep retouching.':
    layer.asset?.type==='image/avif'?'Use a PNG, JPEG or WebP photo.':hint
  const unlock=layer.locked?action('lock','Unlock layer','unlock','Unlock layer','outline'):
    !layer.visible?action('show','Show layer','eye','Show layer','outline'):''
  return '<p>'+message+'</p>'+unlock+picker+action('image','Place a photo','image','Place photo…','outline')
}

export function retouchPanel(s,range){
  if(s.doc.layers.length>=maxLayers)return '<p>Each repair adds a layer. Remove a layer to make room for another.</p>'
  if(!canRetouch(s.doc))return choosePhoto(s)
  const p=s.prefs,auto=p.patchMode==='auto',heal=p.patchMode==='heal'
  const tabs=`<div class="cp-tabs cp-brush-tabs">${Object.entries(modes).map(([id,name])=>tab(id,name,p.patchMode===id)).join('')}</div>`
  if(p.patchMode==='remove')return (s.removal?'':tabs)+removePanel(s,range)
  const message=auto?(p.patchLine?'Drag between the ends of a wire. Wire preset fits the curve and width. Set Width to keep a fixed size.':
    'Tap a spot or paint over a mark. Choose Line for wires.'):
    s.pickingSource?'Tap clean texture on the photo to set the source.':
    heal?'Heal matches local light and color. Paint directly or choose a clean source.':
    s.samplePin?'Paint to copy the marked texture.':'Pick clean texture first, then paint where you want a copy.'
  const pin=action('patch-source','Set source ('+alt+' + click)','target',s.pickingSource?'Cancel':s.samplePin?'Change source':'Set source',s.pickingSource?'active':'outline')
  const manual=`<div class="cp-row cp-quick">${pin}${s.samplePin?action('patch-clear','Clear source','reset','Clear'):''}</div>`
  return `${tabs}
    <div class="cp-tabs cp-brush-tabs">${tab('brush','Brush',!p.patchLine)+tab('line','Line',p.patchLine)}</div>
    ${range(p,'patchSize',2,320,' px',1,true)}
    ${auto?`<div class="cp-row wire-options"><label class="cp-check"><input type="checkbox" data-pref="patchSnap" ${p.patchSnap?'checked':''}>Snap to wires</label>
      ${action('patch-wire','Wire preset · Fit the curve and width from an 8 px line','','Wire preset','outline')}</div>`:manual}
    ${auto?'<p id="cp-snap-width" '+(!p.patchSnap||p.patchSize<=16?'hidden':'')+'>Reduce Width to 16 px or less for wire snapping.</p>':''}
    <p aria-live="polite">${message} Each stroke adds a layer.</p>
    <details data-section="patch" ${s.sections.patch?'open':''}><summary>Brush settings</summary>
      ${range(p,'patchFeather',0,100,'%',1,true)+range(p,'patchOpacity',1,100,'%',1,true)}
      ${heal?range(p,'patchMatch',0,100,'%',1,true):''}
      <p>${alt} + scroll or [ ] to resize. ${auto?'':alt+' + click to set the source.'}</p>
    </details>`
}

export function patchCommand(s,key){
  if(key==='remove')enterRemove(s)
  if(key==='wire')Object.assign(s.prefs,{patchSize:8,patchLine:true,patchSnap:true,patchMode:'auto',wirePreset:true})
  if(key==='brush'||Object.hasOwn(modes,key))s.prefs.wirePreset=false
  if(key==='line'||key==='brush')s.prefs.patchLine=key==='line'
  if(key==='clear')s.samplePin=null
  if(Object.hasOwn(modes,key))s.prefs.patchMode=key
  s.pickingSource=key==='source'&&!s.pickingSource
  s.refresh()
}

export function syncRetouch(s,pos,scale){
  const el=$('cp-retouch-mark'),l=s.layer
  const active=s.tool==='retouch'&&s.prefs.patchMode!=='remove'&&canRetouch(s.doc)
  if(!active&&el.hasAttribute('hidden'))return
  el.toggleAttribute('hidden',!active)
  if(!active)return
  Object.assign(el.style,{...pos,transform:pos.transform+' scale('+(l.flipX?-1:1)+','+(l.flipY?-1:1)+')'})
  el.setAttribute('viewBox','0 0 '+l.width+' '+l.height)
  const pin=el.lastElementChild
  const on=s.samplePin&&s.prefs.patchMode!=='auto'
  pin.toggleAttribute('hidden',!on)
  if(on)pin.setAttribute('transform','translate('+s.samplePin[0]*l.width+' '+s.samplePin[1]*l.height+') scale('+1/scale+')')
}

export function retouchStroke(s,origin,e,localPoint){
  const l=s.layer,p=s.prefs
  if(!canRetouch(s.doc))return notify('Choose a photo in the Retouch panel first.')
  const first=localPoint(l,origin)
  if(first.x!==clamp(first.x)||first.y!==clamp(first.y))return notify('Start inside the selected photo.')
  const points=[[first.x,first.y]],mode=p.patchMode
  const pick=mode!=='auto'&&(s.pickingSource||e.altKey||mode==='clone'&&!s.samplePin)
  if(pick)return {update(){},finish(cancel){
    if(cancel)return
    s.samplePin=points[0]
    s.pickingSource=false
    s.refresh()
  }}
  const path=$('cp-retouch-mark').firstElementChild
  const coord=([x,y])=>x*l.width+' '+y*l.height
  const start='M'+coord(points[0])
  let d=start,frame
  function preview(){
    frame=null
    path.setAttribute('d',d)
  }
  path.setAttribute('stroke-width',p.patchSize)
  path.setAttribute('d',d+'l0 0')
  return {
    update(point){
      const local=localPoint(l,point),xy=[clamp(local.x),clamp(local.y)]
      if(p.patchLine){points.length=1;d=start}
      const last=points.at(-1)
      if(Math.hypot((last[0]-xy[0])*l.width,(last[1]-xy[1])*l.height)<.1&&!p.patchLine)return
      points.push(xy)
      d+='L'+coord(xy)
      if(points.length>=2048){
        points.splice(0,points.length,...simplifyPath(points,l.width,l.height,p.patchSize/2))
        d='M'+points.map(coord).join('L')
      }
      if(!frame)frame=requestAnimationFrame(preview)
    },
    finish(cancel){
      cancelAnimationFrame(frame)
      path.removeAttribute('d')
      if(cancel)return
      const stroke={points,mode,size:p.patchSize,feather:p.patchFeather,opacity:p.patchOpacity,match:p.patchMatch,
        snap:p.patchSnap,preset:!!(p.wirePreset&&p.patchLine&&p.patchSnap&&mode==='auto'),pin:s.samplePin}
      s.run('Retouching photo',async signal=>{
        const next=await s.retouch.apply(s.doc,stroke,modes[mode],signal)
        await s.load(next,modes[mode],signal,false)
      })
    }
  }
}
