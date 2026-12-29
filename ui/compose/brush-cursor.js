import {paintingRemoval} from './remove.js'
import {canRetouch} from '../../lib/compose/repair.js'
import {$} from '../shell.js'
import {wheelSize} from '../wheel.js'

// Patch, Heal and Clone use layer pixels. Paint and mask brushes use screen pixels.
// Resizing only updates the cursor and slider, leaving layer history intact.
export function brushCursor(s,board){
  const ring=$('cp-cursor'),badge=$('cp-diameter')
  let point,timer,slider,precise
  const field=()=>s.tool==='brush'?'radius':s.tool==='paint'?'paintSize':
    s.tool==='retouch'&&s.prefs.patchMode==='remove'?(paintingRemoval(s)?'removeSize':null):
    s.tool==='retouch'&&canRetouch(s.doc)?'patchSize':null
  const diameter=size=>s.tool==='retouch'&&s.prefs.patchMode!=='remove'?Math.max(3,size*s.board.view.k*s.layer.scale):size
  function dismiss(){
    clearTimeout(timer)
    badge.hidden=true
  }
  s.signal.addEventListener('abort',dismiss)
  function sync(){
    const size=diameter(s.prefs[field()])
    const hidden=!size||!point||board.classList.contains('cp-hand')||s.picker?.active
    if(ring.hidden!==!!hidden)ring.hidden=!!hidden
    if(ring.hidden)return
    Object.assign(ring.style,{left:point.x+'px',top:point.y+'px',width:size+'px',height:size+'px'})
  }
  function move(position){
    if(!badge.hidden&&(!position||position.x!==point?.x||position.y!==point?.y))dismiss()
    point=position
    sync()
  }
  function resize(step,pixels,position){
    const key=field()
    if(!key||s.picker.active||board.classList.contains('cp-hand'))return false
    const input=$('cp-inspector').querySelector('[data-pref="'+key+'"]')
    if(!input)return false
    if(position)point=position
    const w=board.clientWidth,h=board.clientHeight
    const value=s.prefs[key]
    if(slider!==input||Math.round(precise)!==value)precise=value
    slider=input
    precise=step?Math.min(+input.max,Math.max(+input.min,value+step)):wheelSize(precise,pixels,input)
    if(Math.round(precise)!==value){
      input.value=Math.round(precise)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
    sync()
    const size=s.prefs[key]
    const x=point?.x??w/2,y=point?.y??h-10
    const gap=point?diameter(size)/2+10:0
    badge.textContent=size+' px'
    badge.style.left=Math.max(38,Math.min(w-38,x))+'px'
    badge.style.top=Math.max(6,Math.min(h-32,y-gap>=32?y-gap-26:y+gap))+'px'
    badge.hidden=false
    clearTimeout(timer)
    timer=setTimeout(dismiss,850)
    return true
  }
  return {move,sync,dismiss,resize}
}
