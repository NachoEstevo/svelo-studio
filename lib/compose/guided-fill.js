// The generator estimates missing structure. Continue real edges and grain
// at camera resolution by matching patches to the prediction AND its intact
// border. Adjacent patches may share an offset, never sample a prior repair.
import {cells,donors} from './texture-fill.js'

export function guideTexture(rgba,mask,box,count,engine) {
  const {width:w,height:h}=box
  const size=Math.max(6,Math.round(Math.sqrt(count)/10),Math.ceil(Math.max(box.w,box.h)/36))
  const r=Math.ceil(.92*size)
  const candidates=donors(w,h,mask,r)
  if(!candidates.pool.length)return
  const unit=rgba.BYTES_PER_ELEMENT===1?1:257
  // Keep only the prediction. Never sample the edited area for texture.
  const guide=new rgba.constructor(box.w*box.h*4)
  const left=box.left-box.x,top=box.top-box.y
  for(let y=0;y<box.h;y++){
    const start=4*((y+top)*w+left)
    guide.set(rgba.subarray(start,start+4*box.w),4*y*box.w)
  }
  const filled=new Uint8Array(mask.length),grid=new Map()
  const matchAt=engine.matcher(rgba,mask,w,r,filled,candidates)
  const todo=cells(w,mask,box,size)
  for(const {x,y} of todo){
    const p=y*w+x,hints=new Set()
    for(const delta of [-1,1,-w,w]){
      const offset=grid.get(p+size*delta)
      if(offset!==undefined)hints.add(offset)
    }
    const {shift,bias}=matchAt(p,hints)
    if(!bias)continue
    grid.set(p,shift)
    for(let j=Math.max(0,y-r);j<=Math.min(h-1,y+r);j++){
      for(let i=Math.max(0,x-r);i<=Math.min(w-1,x+r);i++){
        const q=j*w+i
        if(!mask[q])continue
        const d=Math.max(Math.abs(x-i),Math.abs(y-j))
        const amount=Math.min(1,(r+1-d)/(.5*size))
        const blend=filled[q] ? amount*.3 : amount
        for(let c=0;c<3;c++){
          const k=q*4+c,t=k+shift*4
          const prediction=guide[4*((j-top)*box.w+i-left)+c]
          const delta=rgba[t]+bias[c]-prediction
          // Guard against copying unrelated high-contrast content. Restore
          // fine grain from taps strictly inside the verified donor patch.
          const grain=d<r?rgba[t]-(rgba[t-4]+rgba[t+4]+rgba[t-4*w]+rgba[t+4*w])*.25:0
          const detail=delta/Math.sqrt(1+delta*delta/(98*unit)**2)
          const corrected=prediction+detail+.32*Math.max(-40*unit,Math.min(40*unit,grain))
          const value=rgba[k]+blend*(corrected-rgba[k])
          rgba[k]=Math.max(0,Math.min(255*unit,Math.round(value)))
        }
        if(amount===1)filled[q]=1
      }
    }
  }
}
