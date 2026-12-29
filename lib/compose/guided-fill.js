// The generator estimates missing structure. Continue real edges and grain
// at camera resolution by matching patches to the prediction AND its intact
// border. Adjacent patches may share an offset, never sample a prior repair.
import {cells,donors} from './texture-fill.js'
import {continueEdges} from './structure.js'

export function guideTexture(rgba,mask,box,count,engine,scene) {
  const {width:w,height:h}=box
  const size=Math.max(6,Math.round(Math.sqrt(count)/10),Math.ceil(Math.max(box.w,box.h)/36))
  const r=Math.ceil(.92*size)
  const candidates=donors(w,h,mask,r)
  if(!candidates.pool.length)return
  const unit=rgba.BYTES_PER_ELEMENT===1?1:257
  const confidence=continueEdges(rgba,mask,box,unit)
  // Keep only the prediction. Never sample the edited area for texture.
  const guide=new rgba.constructor(box.w*box.h*4)
  const left=box.left-box.x,top=box.top-box.y
  for(let y=0;y<box.h;y++){
    const start=4*((y+top)*w+left)
    guide.set(rgba.subarray(start,start+4*box.w),4*y*box.w)
  }
  const filled=new Uint8Array(mask.length),grid=new Map()
  const matchAt=engine.matcher(rgba,mask,w,r,filled,candidates,scene)
  const grainLimit=40*unit,localLimit=50*unit,peak=255*unit,cap=(98*unit)**2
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
    // Even a good color match may belong to another object. Favor the
    // predicted shape over donor color if the material class differs.
    const target=scene.row[y]+scene.col[x]
    const qy=Math.floor((p+shift)/w)
    const donor=scene.labels[scene.row[qy]+scene.col[p+shift-qy*w]]
    const mismatch=donor===4?0:1-1/scene.affinity[4*target+donor]
    const structured=scene.prob[4*target+1]+scene.prob[4*target+2]
    const protect=.18*mismatch+.21*structured
    const lo=Math.max(0,x-r),hi=Math.min(w-1,x+r),bottom=Math.min(h-1,y+r)
    for(let j=Math.max(0,y-r);j<=bottom;j++){
      const dy=Math.abs(y-j)
      for(let i=lo,q=j*w+lo,index=(j-top)*box.w+lo-left;i<=hi;i++,q++,index++){
        if(!mask[q])continue
        const d=Math.max(Math.abs(x-i),dy)
        const amount=Math.min(1,(r+1-d)/(.5*size))
        const blend=filled[q] ? amount*.3 : amount
        const weight=protect+(1-protect)*.55*(confidence[index]/255)**2
        for(let c=0;c<3;c++){
          const k=q*4+c,t=k+shift*4
          const prediction=guide[4*index+c],src=rgba[t]
          const delta=src+bias[c]-prediction
          // Guard against copying unrelated high-contrast content. Restore
          // fine grain from taps strictly inside the verified donor patch.
          const grain=d<r?src-(rgba[t-4]+rgba[t+4]+rgba[t-4*w]+rgba[t+4*w])*.25:0
          const detail=delta/Math.sqrt(1+delta*delta/cap)
          // Where both sides agree, keep their color and borrow primarily
          // the donor's local variation, measured inside the intact patch.
          const local=d<=r-3?src-(rgba[t-12]+rgba[t+12]+rgba[t-12*w]+rgba[t+12*w])*.25:grain
          const corrected=prediction+detail*(1-weight)+1.45*weight*Math.max(-localLimit,Math.min(localLimit,local))+
            .32*Math.max(-grainLimit,Math.min(grainLimit,grain))
          const value=rgba[k]+blend*(corrected-rgba[k])
          // Values are bounded to camera levels. Truncation after adding a
          // half rounds positive values, and the clamp takes care of negatives.
          rgba[k]=Math.max(0,Math.min(peak,(value+.5)|0))
        }
        if(amount===1)filled[q]=1
      }
    }
  }
}
