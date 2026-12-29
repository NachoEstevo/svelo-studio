import {$} from '../shell.js'

// Preview offsets use document units. The mask is defined before the
// group transform, so unrotate and unscale a pointer delta to edit it.
export function groupDrag(form,doc,value,blocked){
  const canvas=$('cp-group-preview')
  const modes=$('cp-group-target')
  const [group,mask]=modes.querySelectorAll('button')
  const hint=$('cp-group-drag')
  let movingMask=false,drag
  function select(next){
    movingMask=next
    group.setAttribute('aria-pressed',!next)
    mask.setAttribute('aria-pressed',next)
  }
  group.onclick=()=>select(false)
  mask.onclick=()=>select(true)
  function sync(){
    const masked=!!$('cp-group-mask').value
    modes.hidden=blocked||!masked
    hint.hidden=!modes.hidden||blocked&&!masked
    hint.textContent=blocked?'Drag to move mask':'Drag to move group'
    canvas.classList.toggle('movable',!blocked||masked)
    select(masked&&(blocked||movingMask))
  }
  canvas.onpointerdown=e=>{
    if(drag||e.button!==0||!canvas.classList.contains('movable')||!form.checkValidity())return
    const keys=movingMask?['x','y']:['dx','dy']
    const rect=canvas.getBoundingClientRect()
    const fit=Math.min(rect.width/doc.width,rect.height/doc.height)
    const scale=movingMask&&!blocked?value('scale')/100:1
    const angle=movingMask&&!blocked?value('rotation')*Math.PI/180:0
    const fields=keys.map(key=>$('cp-group-'+key))
    drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,
      c:Math.cos(angle)/(fit*scale),s:Math.sin(angle)/(fit*scale),
      fields,start:fields.map(el=>el.value),x:value(keys[0]),y:value(keys[1])}
    canvas.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const {startX,startY,c,s,fields,x,y}=drag
    const dx=e.clientX-startX,dy=e.clientY-startY
    fields[0].value=+(x+c*dx+s*dy).toFixed(3)
    fields[1].value=+(y-s*dx+c*dy).toFixed(3)
    form.oninput()
  }
  canvas.onpointerup=e=>{
    if(drag?.id===e.pointerId)drag=null
  }
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(drag?.id!==e.pointerId)return
    drag.fields.forEach((el,i)=>{el.value=drag.start[i]})
    drag=null
    form.oninput()
  }
  return sync
}
