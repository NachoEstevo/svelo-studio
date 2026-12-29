import {groupRow} from './groups.js'
import {$,escape} from '../shell.js'
import {icon} from '../icons.js'
import {moveLayer,selectLayer,updateLayer,clipping,isShown} from '../../lib/compose/document.js'
import {isSelection,supportsMask} from './shell.js'

function thumbnail(src,mask=false){
  const canvas=document.createElement('canvas')
  canvas.width=88
  canvas.height=68
  const ctx=canvas.getContext('2d')
  if(mask){
    ctx.fillStyle='#000'
    ctx.fillRect(0,0,88,68)
  }
  const scale=Math.min(88/src.width,68/src.height),w=src.width*scale,h=src.height*scale
  ctx.drawImage(src,(88-w)/2,(68-h)/2,w,h)
  return canvas
}

function row(layer,s){
  const item=document.createElement('div')
  const name=escape(layer.name)
  item.dataset.layer=layer.id
  item.className='cp-layer'
  item.classList.toggle('cp-current',layer===s.layer)
  item.classList.toggle('cp-muted',!isShown(layer))
  item.draggable=!layer.locked
  item.setAttribute('role','listitem')
  item.innerHTML=`<button data-op="visible" aria-label="${layer.visible?'Hide':'Show'} ${name}">${icon(layer.visible?'eye':'hide',16)}</button>
    <button class="cp-pick" data-op="pick" aria-pressed="${layer===s.layer}" aria-label="Select ${name}" title="${name}">
      ${layer.clipTo?icon('clipTo',15):''}
      <i>${layer.type==='text'?icon('type'):''}</i><span id="cp-name-${layer.id}">${name}</span></button>
    ${layer.mask?'<button class="cp-matte" title="Edit mask" data-op="mask" aria-label="Edit mask"></button>':''}
    ${layer.locked?'<button data-op="unlock" title="Unlock layer" aria-label="Unlock layer">'+icon('lock',15)+'</button>':''}
    <button data-op="more" title="More layer actions (Shift+F10)" aria-label="More layer actions"
      aria-describedby="cp-name-${layer.id}" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>`
  const tile=item.querySelector('.cp-pick i')
  if(layer.smartId)tile.insertAdjacentHTML('beforeend',`<svg class="cp-smart-mark" role="img" aria-label="Smart Text" viewBox="0 0 20 20">
    <path d="m8 8 4-4a3 3 0 0 1 4 4l-3 3m-1 1-4 4a3 3 0 0 1-4-4l3-3m1 3 4-4"/></svg>`)
  if(layer.type==='adjustment')tile.innerHTML=icon('edit')
  if(layer.type==='image')tile.append(thumbnail(s.sources.get(layer.asset)))
  if(layer.type==='fill')tile.style.background=layer.color
  if(layer.mask)item.querySelector('.cp-matte').append(thumbnail(s.sources.get(layer.mask),true))
  return item
}

export function stack(s){
  const {layer,doc}=s
  const list=$('cp-layers')
  const was=list.querySelector('.cp-current')?.dataset.layer
  const top=list.scrollTop
  s.collapsed??=new Set()
  if(was&&was!==layer.id)layer.folders?.forEach(f=>s.collapsed.delete(f.id))
  const rows=[],seen=new Set()
  for(const l of doc.layers.slice().reverse()){
    const path=l.folders||[]
    let hidden=false
    path.forEach((f,i)=>{
      if(!hidden&&!seen.has(f.id)){
        const heading=groupRow(s,f,i,s.collapsed.has(f.id))
        if(s.collapsed.has(f.id)&&layer.folders?.some(g=>g.id===f.id))heading.classList.add('cp-selected')
        rows.push(heading)
        seen.add(f.id)
      }
      hidden||=s.collapsed.has(f.id)
    })
    const item=row(l,s)
    if(path.length)item.style.paddingLeft=(9+9*path.length)+'px'
    item.hidden=hidden
    rows.push(item)
  }
  list.replaceChildren(...rows)
  list.scrollTop=top
  if(was!==layer.id&&!list.querySelector('.cp-current').hidden){
    const current=list.querySelector('.cp-current')
    if(current.offsetTop<top)list.scrollTop=current.offsetTop
    else if(current.offsetTop+current.offsetHeight>top+list.clientHeight)
      list.scrollTop=current.offsetTop+current.offsetHeight-list.clientHeight
  }
  $('cp-count').textContent=doc.layers.length
  $('cp-badge').textContent=doc.layers.length
  $('cp-blend').value=layer.blend
  $('cp-opacity').value=Math.round(layer.opacity*100)
  $('cp-percent').textContent=$('cp-opacity').value+'%'
  $('cp-blend').disabled=layer.locked||layer.type==='adjustment'
  $('cp-opacity').disabled=layer.locked
  const cmd=name=>$('cp-stack').querySelector('[data-cmd="'+name+'"]')
  const clip=clipping(doc)
  cmd('clip').disabled=!clip.allowed
  cmd('clip').classList.toggle('active',clip.linked)
  cmd('clip').setAttribute('aria-pressed',clip.linked)
  cmd('clip').setAttribute('aria-label',cmd('clip').title=clip.linked?'Release clipping mask':'Clip to layer below')
  cmd('lock').innerHTML=icon(layer.locked?'lock':'unlock',17)
  cmd('lock').setAttribute('aria-label',cmd('lock').title=layer.locked?'Unlock layer':'Lock layer')
  cmd('mask').disabled=layer.locked||!supportsMask(layer,'brush')
  cmd('mask').classList.toggle('active',!!layer.mask)
  cmd('delete').disabled=layer.locked||doc.layers.length<=1||clip.anchor
  cmd('delete').title=clip.anchor?'Release clipping mask before deleting the base':'Delete layer'
  cmd('up').disabled=clip.fixed||clip.last===doc.layers.length-1
  cmd('down').disabled=clip.fixed||clip.first===0
}

export function pick(s,id,mask=false){
  if(mask)s.pane()
  const doc=selectLayer(s.doc,id)
  if(doc===s.doc&&!mask)return
  s.history.replace(doc)
  if(mask||isSelection(s.tool)){
    s.tool=mask&&!s.layer.locked?'brush':'move'
    s.maskEraser=false
  }
  s.overlay=false
  s.refresh()
}

export function bindLayers(s){
  let group,dragged
  const list=$('cp-layers')
  $('cp-blend').onchange=e=>s.patch({blend:e.target.value},'Blend mode')
  $('cp-opacity').oninput=e=>{
    $('cp-percent').textContent=e.target.value+'%'
    s.patch({opacity:Number(e.target.value)/100},'Opacity',group??={},true)
  }
  $('cp-opacity').onchange=()=>{
    group=null
    if(s.tool==='retouch')s.refresh()
  }
  list.onclick=e=>{
    const op=e.target.closest('button')?.dataset.op,id=e.target.closest('.cp-layer')?.dataset.layer
    const l=s.doc.layers.find(l=>l.id===id)
    if(!l||op==='more')return
    if(op==='visible')s.change(updateLayer(s.doc,id,{visible:!l.visible}),l.visible?'Hide layer':'Show layer')
    else if(op==='unlock')s.change(updateLayer(s.doc,id,{locked:false}),'Unlock layer')
    else pick(s,id,op==='mask')
  }
  list.ondblclick=e=>{
    if(e.target.closest('.cp-pick'))s.command('rename')
  }
  list.ondragstart=e=>{
    const item=e.target.closest('.cp-layer')
    if(!item?.draggable)return e.preventDefault()
    dragged=item.dataset.layer
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('text/plain',dragged)
  }
  const clear=()=>list.querySelectorAll('.cp-target').forEach(el=>el.classList.remove('cp-target'))
  list.ondragover=e=>{
    if(!dragged)return
    e.preventDefault()
    clear()
    const target=e.target.closest('.cp-layer')
    if(target&&target.dataset.layer!==dragged)target.classList.add('cp-target')
  }
  list.ondragend=()=>{dragged=null;clear()}
  list.ondrop=e=>{
    if(!dragged)return
    e.preventDefault()
    const id=e.target.closest('.cp-layer')?.dataset.layer
    const index=s.doc.layers.findIndex(l=>l.id===id)
    if(index>=0)s.change(moveLayer(s.doc,dragged,index),'Reorder layers')
    dragged=null
    clear()
  }
}
