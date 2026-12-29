import {snapshot,check,maxLayers,maxDepth} from './document-layer.js'
import {stackRange} from './document.js'

function bounds(layers,index,depth){
  const folder=layers[index].folders?.[depth]
  if(!folder)return stackRange(layers,index)
  let low=index,high=index
  while(layers[low-1]?.folders?.[depth]?.id===folder.id)low--
  while(layers[high+1]?.folders?.[depth]?.id===folder.id)high++
  return [low,high]
}

// Endpoints can sit inside different subgroups. Wrap whole siblings at
// their nearest common parent, including any attached clipping masks.
export function groupRange(doc,from,to){
  const {layers}=doc
  const a=layers.findIndex(l=>l.id===from),b=layers.findIndex(l=>l.id===to)
  check(a>=0&&b>=0)
  let depth=0
  while(layers[a].folders?.[depth]&&layers[a].folders[depth].id===layers[b].folders?.[depth]?.id)depth++
  const low=bounds(layers,Math.min(a,b),depth)[0],high=bounds(layers,Math.max(a,b),depth)[1]
  const allowed=layers.slice(low,high+1).every(l=>(l.folders?.length||0)<maxDepth)
  return {low,high,depth,allowed}
}

export function groupLayers(doc,from,to,name){
  const {low,high,depth,allowed}=groupRange(doc,from,to)
  check(allowed,'Use at most four nested groups.')
  const folder=Object.freeze({id:crypto.randomUUID(),name,opacity:1,blend:'source-over',visible:true})
  const layers=doc.layers.map((layer,i)=>{
    if(i<low||i>high)return layer
    const folders=layer.folders?.slice()||[]
    folders.splice(depth,0,folder)
    return {...layer,folders}
  })
  return snapshot({...doc,layers,activeId:from})
}

export function groupInfo(doc,id){
  const {layers}=doc
  const index=layers.findIndex(l=>l.folders?.some(f=>f.id===id))
  check(index>=0)
  const depth=layers[index].folders.findIndex(f=>f.id===id)
  const [low,high]=bounds(layers,index,depth)
  const parent=layers[index].folders[depth-1]?.id
  const adjacent=i=>layers[i]&&layers[i].folders?.[depth-1]?.id===parent?bounds(layers,i,depth):null
  return {folder:layers[index].folders[depth],depth,low,high,up:adjacent(high+1),down:adjacent(low-1),
    canCopy:layers.length+high-low+1<=maxLayers}
}

export function editGroup(doc,id,patch){
  const {depth,low,high,folder}=groupInfo(doc,id)
  const updated=patch&&Object.freeze({...folder,...patch,id})
  const layers=doc.layers.map((l,i)=>{
    if(i<low||i>high)return l
    const folders=l.folders.slice()
    folders.splice(depth,1,...(updated?[updated]:[]))
    const result={...l,folders}
    if(!folders.length)delete result.folders
    return result
  })
  return snapshot({...doc,layers})
}

export function moveGroup(doc,id,direction){
  const info=groupInfo(doc,id)
  const next=info[direction]
  if(!next)return doc
  const {low,high}=info,layers=doc.layers.slice()
  const batch=layers.splice(low,high-low+1)
  layers.splice(direction==='up'?next[1]+1-batch.length:next[0],0,...batch)
  return snapshot({...doc,layers})
}

export function copyGroup(doc,id){
  const {low,high,depth,canCopy}=groupInfo(doc,id)
  check(canCopy,'A composition can have at most 64 layers.')
  const ids=new Map(),layers=doc.layers.slice()
  function fresh(key){
    if(!ids.has(key))ids.set(key,crypto.randomUUID())
    return ids.get(key)
  }
  const copies=layers.slice(low,high+1).map(layer=>({
    ...layer,id:fresh(layer.id),...(layer.clipTo?{clipTo:fresh(layer.clipTo)}:{}),
    folders:layer.folders.map((f,i)=>i<depth?f:{...f,id:fresh(f.id),name:i===depth?f.name.slice(0,251)+' copy':f.name})
  }))
  for(const layer of copies){
    if(layer.repairOf&&ids.has(layer.repairOf))layer.repairOf=ids.get(layer.repairOf)
  }
  layers.splice(high+1,0,...copies)
  return snapshot({...doc,layers,activeId:ids.get(doc.activeId)||copies.at(-1).id})
}

// Include hidden siblings and both sides of a clip so toggling visibility
// never changes the pivot. Text uses the current font's measured bounds.
export function groupGeometry(doc,id,measure=l=>l){
  const {low,high}=groupInfo(doc,id)
  const members=doc.layers.slice(low,high+1)
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const l of members){
    if(l.type==='adjustment')continue
    const {width,height}=measure(l)
    const angle=l.rotation*Math.PI/180
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
    const w=(width*c+height*s)*l.scale/2,h=(width*s+height*c)*l.scale/2
    left=Math.min(left,l.x-w)
    right=Math.max(right,l.x+w)
    top=Math.min(top,l.y-h)
    bottom=Math.max(bottom,l.y+h)
  }
  if(left===Infinity)return {x:doc.width/2,y:doc.height/2,width:doc.width,height:doc.height,
    blocked:'Add a visual layer to transform this group.'}
  const blocked=members.some(l=>l.locked)?'Unlock all layers to transform this group.':
    members.some(l=>l.type==='adjustment'&&l.mask)?'Masked adjustments are fixed to the canvas.':''
  return {x:(left+right)/2,y:(top+bottom)/2,width:right-left,height:bottom-top,blocked}
}

export function transformGroup(doc,id,{dx=0,dy=0,scale=1,rotation=0},measure){
  if(dx===0&&dy===0&&scale===1&&rotation===0)return doc
  const {low,high,depth}=groupInfo(doc,id)
  const {x,y,blocked}=groupGeometry(doc,id,measure)
  check(!blocked,blocked)
  check([dx,dy,scale,rotation].every(Number.isFinite)&&scale>0,'Use a positive group scale and finite offsets.')
  const angle=rotation*Math.PI/180,c=Math.cos(angle)*scale,s=Math.sin(angle)*scale
  function place(item){
    const a=item.x-x,b=item.y-y
    return {...item,x:x+dx+c*a-s*b,y:y+dy+s*a+c*b,rotation:(item.rotation+rotation)%360}
  }
  const layers=doc.layers.slice()
  for(let i=low;i<=high;i++){
    const l=layers[i]
    const folders=l.folders.map((f,j)=>{
      if(j<depth||!f.mask)return f
      const mask=place(f.mask)
      return {...f,mask:{...mask,width:mask.width*scale,height:mask.height*scale}}
    })
    layers[i]=l.type==='adjustment'?{...l,folders}:{...place(l),scale:l.scale*scale,folders}
  }
  return snapshot({...doc,layers})
}
