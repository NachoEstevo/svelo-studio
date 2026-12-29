// The generator estimates missing structure. Continue real edges and grain
// at camera resolution by matching patches to the prediction AND its intact
// border. Adjacent patches may share an offset, never sample a prior repair.
import {cells,donors} from './texture-fill.js'

function match(rgba,mask,filled,width,center,radius,candidates,hints,unit) {
  const taps=[],step=Math.max(1,Math.ceil(radius/4))
  const x=center%width
  let total=0
  for(let y=-radius;y<=radius;y+=step)for(let j=-radius;j<=radius;j+=step){
    const q=center+y*width+j
    if(q<0||q>=mask.length||x+j<0||x+j>=width)continue
    const weight=!mask[q] ? 1 : filled[q] ? .52 : .15
    total+=weight
    taps.push((q-center)*4,rgba[q*4],rgba[q*4+1],rgba[q*4+2],weight)
  }
  let best=Infinity,shift,bias
  function tryPatch(q,priority){
    if(!candidates.valid(q))return
    let cost=0,red=0,green=0,blue=0
    for(let i=0;i<taps.length;i+=5){
      const k=q*4+taps[i],weight=taps[i+4]
      const a=taps[i+1]-rgba[k],b=taps[i+2]-rgba[k+1],c=taps[i+3]-rgba[k+2]
      red+=a*weight
      green+=b*weight
      blue+=c*weight
      cost+=weight*(a*a+b*b+c*c)
      if(cost*priority>best*1.8)return
    }
    cost-=.4*(red*red+green*green+blue*blue)/total
    cost=(cost+total*unit*unit*24)*priority
    if(cost<best){
      best=cost
      shift=q-center
      const clip=v=>Math.max(-28*unit,Math.min(28*unit,v*.67/total))
      bias=[clip(red),clip(green),clip(blue)]
    }
  }
  for(const d of hints)tryPatch(center+d,.48)
  // Seek a phase-aligned continuation of road markings and masonry.
  const reach=Math.min(200,16*radius),stride=Math.ceil(reach/96)
  for(let i=-reach;i<=reach;i+=stride){
    if(x+i>=0&&x+i<width)tryPatch(center+i,.44+.35*Math.abs(i)/reach)
    tryPatch(center+width*i,.65+.28*Math.abs(i)/reach)
  }
  let seed=center
  const n=Math.min(candidates.pool.length,165)
  for(let i=0;i<n;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    tryPatch(candidates.pool[Math.floor((i+seed/4294967296)*candidates.pool.length/n)],1)
  }
  if(bias){
    for(let d=4;d>=1;d>>=1){
      const q=center+shift
      for(let y=-1;y<=1;y++)for(let u=-1;u<=1;u++)tryPatch(q+d*(u+width*y),.94)
    }
  }
  return {shift,bias}
}

export function guideTexture(rgba,mask,box,count) {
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
  const todo=cells(w,mask,box,size)
  for(const {x,y} of todo){
    const p=y*w+x,hints=new Set()
    for(const delta of [-1,1,-w,w]){
      const offset=grid.get(p+size*delta)
      if(offset!==undefined)hints.add(offset)
    }
    const {shift,bias}=match(rgba,mask,filled,w,p,r,candidates,hints,unit)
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
