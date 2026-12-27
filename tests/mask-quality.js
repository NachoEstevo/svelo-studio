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

export async function scorePhoto(entry,file,truth,modes=modesFor(entry.group)) {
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
        const url=await autoMask(img,mode,mode==='subject'?entry:undefined)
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
    const key=r.iou===null?'No '+(r.mode||'sky'):r.mode==='subject'?r.group+' · click':r.mode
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
