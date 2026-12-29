import {combineMask,maskBlob} from './selection.js'

// Only the current mask needs a decoded canvas. Snapshot immediately and
// await the PNG only when used. Rapid taps can continue during encoding.
export function removalDraft(){
  const steps=[null]
  let at=0,mask=null
  function replace(next){
    if(mask&&mask!==next)mask.width=mask.height=0
    mask=next
  }
  function trim(){
    let bytes=0
    for(let i=steps.length-1;i>=0;i--){
      bytes+=steps[i]?.size||0
      if(i<at-1&&(bytes>16*1024*1024||steps.length-i>25)){
        steps.splice(0,i+1)
        at-=i+1
        break
      }
    }
  }
  return {
    get mask(){return mask},
    get prompt(){return steps[at]?.prompt},
    get canUndo(){return at>0},
    get canRedo(){return at<steps.length-1},
    async encode(){
      return await steps[at]?.ready||maskBlob(mask)
    },
    mark(next,prompt){
      const step=next?{prompt}:null
      if(step)step.ready=maskBlob(next).then(blob=>{
        step.size=blob.size
        trim()
        return blob
      },()=>null)
      steps.splice(++at,steps.length,step)
      replace(next)
      trim()
    },
    async step(direction,signal){
      const index=at+(direction==='undo'?-1:1)
      if(index<0||index>=steps.length)return
      const target=steps[index],blob=await target?.ready
      if(target&&!blob)throw Error('Could not restore this selection.')
      const frame=blob?await createImageBitmap(blob):null
      try{
        signal.throwIfAborted()
        replace(frame?combineMask(null,frame):null)
        at+=direction==='undo'?-1:1
      }finally{frame?.close()}
    },
    dispose(){
      replace(null)
      steps.length=0
    }
  }
}
