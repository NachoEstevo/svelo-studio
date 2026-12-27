import {autoMask} from '../lib/subject.js'

// Ground truth from docs/masks/coco.py. Value 255 means unlabeled and is
// intentionally excluded. Value 2 denotes other annotated people.
export function scoreSelection(truth,rgba,w,h,all=false) {
  if(w*h!==truth.length||(rgba&&4*w*h!==rgba.length))throw Error('The reference dimensions differ.')
  let hit=0,miss=0,extra=0,count=0,edge=0,errors=0
  const inside=i=>truth[i]===1||all&&truth[i]===2
  function boundary(i,j){return truth[j]!==255&&inside(i)!==inside(j)}
  for(let i=0;i<truth.length;i++){
    if(truth[i]===255)continue
    const fg=!!rgba&&rgba[4*i]>127
    const label=inside(i)
    if(label){if(fg)hit++;else miss++}
    else if(fg)extra++
    count++
    if(i>=2*w&&i<(h-2)*w&&i%w>=2&&i%w<w-2&&
        (boundary(i,i-2*w)||boundary(i,i+2*w)||boundary(i,i-2)||boundary(i,i+2))){
      edge++
      if(label!==fg)errors++
    }
  }
  if(!count)throw Error('No labeled pixels in this reference.')
  const iou=hit+miss?hit/(hit+miss+extra):null
  return {iou,hit,miss,extra,coverage:(hit+extra)/count,edge,errors}
}

export function modesFor(group) {
  if(group==='absent')return ['water','vegetation']
  if(group==='waterRegion')return ['water']
  if(group==='vegetation')return ['vegetation']
  if(group==='people')return ['people','subject']
  return ['animals','objects','transport'].includes(group)?['subject']:['sky']
}

// Simulate a loose, slightly off-center drag. The model gets the box center
// only. A separate click uses the label's deepest interior point as a control.
export function boxPrompt({id,box:[x,y,w,h]}) {
  const fx=(+id%19)/18,fy=(Math.floor(+id/19)%17)/16
  const cx=x+w*(.5+(fx-.5)*.18),cy=y+h*(.5+(fy-.5)*.18)
  const sw=(1.14+.20*fy)*w,sh=(1.14+.20*fx)*h
  const sx=Math.max(0,cx-.5*sw),sy=Math.max(0,cy-.5*sh)
  return [sx,sy,Math.min(1,cx+.5*sw)-sx,Math.min(1,cy+.5*sh)-sy]
}

function prompt(mode,entry) {
  if(mode==='subject')return {x:entry.x,y:entry.y}
  if(mode!=='box'&&mode!=='center')return
  const box=boxPrompt(entry)
  if(mode==='box')return {box}
  return {x:box[0]+box[2]/2,y:box[1]+box[3]/2}
}

export async function scorePhoto(entry,file,truth,modes=entry.box?['subject','center','box']:modesFor(entry.group)) {
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const w=canvas.width=img.width,h=canvas.height=img.height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const rows=[]
  try {
    for(const mode of modes) {
      let empty=false,mask
      const start=performance.now()
      try{
        const point=prompt(mode,entry)
        const url=await autoMask(img,point?'subject':mode,point)
        const bitmap=new Image()
        bitmap.src=url
        await bitmap.decode()
        ctx.drawImage(bitmap,0,0,w,h)
        mask=ctx.getImageData(0,0,w,h).data
      }catch(e){
        if(!/No clear|Click closer|No .*found/.test(e.message))throw e
        empty=true
      }
      const ms=Math.round(performance.now()-start)
      rows.push({...entry,mode,ms,empty,...scoreSelection(truth,mask,w,h,mode==='people')})
    }
    return rows
  }finally{img.close();canvas.width=0}
}

export function summarize(rows) {
  const groups=new Map()
  for(const r of rows){
    const key=r.iou===null?'No '+(r.mode||'sky'):r.box?r.group+' · '+r.mode:r.mode==='subject'?r.group+' · click':r.mode
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(r)
  }
  return Array.from(groups,([key,list])=>{
    const mean=fn=>list.reduce((s,r)=>s+fn(r),0)/list.length
    const value=key.startsWith('No ')?mean(r=>r.coverage>.01):mean(r=>r.iou)
    const edge=list.reduce((s,r)=>s+r.edge,0)
    const acc=edge?1-list.reduce((s,r)=>s+r.errors,0)/edge:null
    const median=list.map(r=>r.ms).sort((a,b)=>a-b)[list.length>>1]
    return [key,list.length,(100*value).toFixed(2)+'%',acc!==null?(100*acc).toFixed(2)+'%':'—',median+' ms'].join('   ')
  }).join('\n')
}
