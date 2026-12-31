import {removalBoxPlan,removalLimit} from './remove-limit.js'
import {combineMask,selectObject} from './selection.js'

// Box inference can spill by up to 10% outside a prompt. Preserve the clean
// border required by Remove if the prompt itself leaves that space. Never
// trim a brush, lasso or a user box that actually reaches the image edge.
export async function removalSubject(source,asset,prompt,frame,margin,signal){
  const plan=prompt.box&&removalBoxPlan(frame,prompt.box,margin)
  const point=plan?{...prompt,retryContext:plan.retryContext}:prompt
  const mask=await selectObject(source,'subject',point,signal,null,asset)
  if(!plan)return {mask}
  const {width:w,height:h}=mask
  const [,,bw,bh]=prompt.box
  const {dx,dy}=plan
  const cx=Math.ceil(dx*w),cy=Math.ceil(dy*h)
  const ctx=mask.getContext('2d')
  if(plan.left)ctx.clearRect(0,0,cx,h)
  if(plan.top)ctx.clearRect(0,0,w,cy)
  if(plan.right)ctx.clearRect(w-cx,0,cx,h)
  if(plan.bottom)ctx.clearRect(0,h-cy,w,cy)
  // A rider and a vehicle can fuse into one subject that exceeds the
  // repair budget. Ask the portrait model only for oversized upright boxes.
  const fraction=removalLimit(frame)/(frame.width*frame.height)
  if(prompt.square||bh*h<bw*w||bw*bh*1.44<fraction)return {mask}
  const limit=fraction*w*h
  function area(canvas){
    const a=canvas.getContext('2d').getImageData(0,0,w,h).data
    let count=0
    for(let k=3;k<a.length;k+=4)if(a[k]>=32)count++
    return count
  }
  const full=area(mask)
  if(full<=limit)return {mask}
  let people,part
  try{
    people=await selectObject(source,'people',null,signal,null,asset)
    part=combineMask(mask,people,'intersect')
    const count=area(part)
    if(count>.12*full&&count<limit){
      mask.width=mask.height=0
      return {mask:part,person:true}
    }
  }catch{
    signal.throwIfAborted()
  }finally{
    if(people)people.width=people.height=0
    if(part&&mask.width)part.width=part.height=0
  }
  return {mask}
}
