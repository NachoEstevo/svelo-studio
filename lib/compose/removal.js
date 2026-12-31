import {combineMask,createMask,maskBlob} from './selection.js'

// Mark transfers ownership of both canvases. Only edit fresh copies.
// Serialize large PNG jobs so rapid strokes cannot pin dozens of RGBA frames.
export function removalDraft(){
  const steps=[null],waiting=new Set()
  let at=0,revision=0,mask=null,protection=null,largeJob=null
  function replace(next,protectedArea){
    if(mask&&mask!==next&&!waiting.has(mask))mask.width=mask.height=0
    if(protection&&protection!==protectedArea&&!waiting.has(protection))protection.width=protection.height=0
    mask=next
    protection=protectedArea
    revision++
  }
  function release(step){
    for(const canvas of step?.queued||[]){
      waiting.delete(canvas)
      if(canvas!==mask&&canvas!==protection)canvas.width=canvas.height=0
    }
    if(step)step.queued=null
  }
  function trim(){
    // Budget queued pixels separately. One large pending frame should
    // never evict an otherwise small history of completed PNGs.
    const budget=16*1024*1024
    let bytes=0,pending=0
    for(let i=steps.length-1;i>=0;i--){
      const step=steps[i]
      bytes+=step?.size||0
      if(step?.queued)pending+=step.queuedBytes
      if(i<at-1&&(bytes>budget||steps.length-i>25||(step?.queued&&pending>budget))){
        steps.splice(0,i+1).forEach(release)
        at-=i+1
        break
      }
    }
  }
  function snapshot(step,canvas){
    return maskBlob(canvas).catch(()=>null).then(blob=>{
      step.size+=blob?.size||0
      return blob
    })
  }
  function capture(step,next,guard){
    const bytes=next.width*next.height*(guard?8:4)
    if(bytes<1024*1024||!largeJob){
      step.ready=snapshot(step,next)
      if(guard)step.protectedReady=snapshot(step,guard)
      if(bytes<1024*1024)return
    }else{
      step.queuedBytes=bytes
      step.queued=guard?[next,guard]:[next]
      step.queued.forEach(c=>waiting.add(c))
      const pair=largeJob.then(()=>{
        if(!step.queued)return []
        const jobs=step.queued.map(canvas=>snapshot(step,canvas))
        release(step)
        return Promise.all(jobs)
      })
      step.ready=pair.then(([blob])=>blob)
      if(guard)step.protectedReady=pair.then(([,blob])=>blob)
    }
    const done=Promise.all([step.ready,step.protectedReady])
    largeJob=done
    done.then(()=>{if(largeJob===done)largeJob=null})
  }
  async function encode(key,canvas){
    if(!canvas)return null
    const step=steps[at],ready=step[key]
    const blob=await ready
    if(blob)return blob
    if(!canvas.width||steps[at]!==step)throw Error('Could not save this selection.')
    // Save the retry in history too. Concurrent callers share one retry.
    if(step[key]===ready)step[key]=snapshot(step,canvas)
    const retry=await step[key]
    if(!retry)throw Error('Could not save this selection.')
    return retry
  }
  return {
    get mask(){return mask},
    get protection(){return protection},
    get prompt(){return steps[at]?.prompt},
    get canUndo(){return at>0},
    get canRedo(){return at<steps.length-1},
    encode(){return encode('ready',mask)},
    encodeProtection(){return encode('protectedReady',protection)},
    mark(next,prompt,protectedArea=null,local=null){
      if(protectedArea&&(!next||protectedArea===next||
        protectedArea.width!==next.width||protectedArea.height!==next.height)){
        throw Error('Protection must match the selection size.')
      }
      const step=next?{prompt,size:0}:null
      if(local){
        // Keep the small RGBA tile instead of encoding a mostly empty PNG.
        // Refine can still materialize the full mask for later brush edits.
        step.size=local.pixels.byteLength
        step.ready=Promise.resolve(local)
      }else if(step)capture(step,next,protectedArea)
      steps.splice(++at,steps.length,step).forEach(release)
      replace(next,protectedArea)
      trim()
    },
    async step(direction,signal){
      const delta=direction==='undo'?-1:1
      const initial=revision
      let index=at+delta,blob,protectedBlob,warning
      // Stage skipped entries until both masks are decoded. Cancellation
      // or a superseding gesture must leave the whole history untouched.
      while(index>=0&&index<steps.length){
        const target=steps[index]
        ;[blob,protectedBlob]=await Promise.all([target?.ready,target?.protectedReady])
        signal.throwIfAborted()
        if(initial!==revision)return
        if(!target||blob&&(!target.protectedReady||protectedBlob))break
        warning='Skipped an incomplete selection. Its mask could not be saved.'
        index+=delta
      }
      const skipped=Math.abs(index-at)-1
      const found=index>=0&&index<steps.length
      if(!found&&!skipped)return
      let frame,protectedFrame
      try{
        if(found&&blob&&!blob.crop)frame=await createImageBitmap(blob)
        if(found&&protectedBlob)protectedFrame=await createImageBitmap(protectedBlob)
        signal.throwIfAborted()
        if(initial!==revision)return
        if(found){
          let next=frame?combineMask(null,frame):null
          if(blob?.crop){
            const {x,y,width,height}=blob.crop
            next=createMask(blob.width,blob.height,false,true)
            next.getContext('2d').putImageData(new ImageData(blob.pixels,width,height),x,y)
          }
          replace(next,protectedFrame?combineMask(null,protectedFrame):null)
        }else revision++
        steps.splice(delta<0?index+1:at+1,skipped)
        if(delta<0)at-=skipped
        if(found)at+=delta
        return warning
      }finally{
        frame?.close()
        protectedFrame?.close()
      }
    },
    dispose(){
      steps.forEach(release)
      replace(null,null)
      steps.length=0
      at=0
    }
  }
}
