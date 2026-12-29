// The context output shares the RGB pass. Each 4 × 4 block of the 64 px
// model input has logits for open surfaces, architecture, objects and foliage.
export function sceneMap(logits,{x,y,size},width,height){
  if(logits.length!==16*16*4)throw Error('Invalid reconstruction context.')
  const labels=new Uint8Array(256),affinity=new Float32Array(1024)
  const prob=new Float32Array(1024)
  for(let p=0;p<256;p++){
    const i=4*p
    let best=0,total=0
    for(let j=1;j<4;j++)if(logits[i+j]>logits[i+best])best=j
    for(let j=0;j<4;j++){
      const v=Math.exp(logits[i+j]-logits[i+best])
      prob[i+j]=v
      total+=v
    }
    let runnerUp=0
    for(let j=0;j<4;j++){
      if(j!==best)runnerUp=Math.max(runnerUp,prob[i+j])
      // The difference from the winning probability is zero for a tie.
      // Uncertain regions barely influence the photometric match.
      affinity[i+j]=1+2*(1-prob[i+j])/total
      prob[i+j]/=total
    }
    // Class 4 is neutral. A close race should not penalize a good donor
    // merely because its argmax came first in the output tensor.
    labels[p]=(1-runnerUp)/total<.05||total>2.5 ? 4 : best
  }
  // Undo the same centered square and pixel-center mapping as Blood, also
  // for rectangular crops near the frame boundary.
  const row=new Int32Array(height),col=new Int32Array(width)
  for(let j=0;j<height;j++)row[j]=16*Math.floor((j+.5-y)*16/size)
  for(let i=0;i<width;i++)col[i]=Math.floor((i+.5-x)*16/size)
  return {labels,affinity,prob,row,col}
}

// Continuations at the original pixel resolution, including thin separate
// runs. Evaluate horizontal and vertical support at each covered position.
export function anchorSurfaces(rgba,mask,box,unit,{prob,row,col}){
  const {width:w,w:bw,h:bh}=box
  const left=box.left-box.x,top=box.top-box.y
  function contrast(a,b){
    return (Math.abs(rgba[4*a]-rgba[4*b])+2*Math.abs(rgba[4*a+1]-rgba[4*b+1])+
      Math.abs(rgba[4*a+2]-rgba[4*b+2]))/(4*unit)
  }
  // Each row/column run ends on intact context. Remove requires three
  // clean pixels beyond the nonzero feather. Never cross a second run.
  const last=new Int32Array(bw).fill(top-1),next=new Int32Array(bw).fill(top)
  for(let j=top;j<top+bh;j++){
    let l=left-1,r=left
    for(let u=0;u<bw;u++){
      const i=u+left,p=j*w+i
      if(!mask[p]){l=i;last[u]=j;continue}
      if(r<=i){
        r=i+1
        while(mask[j*w+r])r++
      }
      if(next[u]<=j){
        let bottom=j+1
        while(mask[bottom*w+i])bottom++
        next[u]=bottom
      }
      // Distant colors stretch into streaks in large gaps. Fade over
      // the second twelve pixels, then leave the interior to the generator.
      const dx=i-l,ex=r-i,dy=j-last[u],ey=next[u]-j
      const near=Math.min(dx,ex,dy,ey)
      if(near>=24)continue
      const a=j*w+l,b=j*w+r,c=last[u]*w+i,d=next[u]*w+i
      const s=(row[j]+col[i])*4
      const built=prob[s+1],obj=prob[s+2]
      const xdist=1/dx+1/ex,ydist=1/dy+1/ey
      const sx=contrast(a,b),sy=contrast(c,d)
      const x=xdist/(1+(sx/96)**2),y=ydist/(1+(sy/96)**2)
      // Manufactured surfaces favor continuation. At a long gap or
      // contrasting endpoints, preserve more of the predicted texture.
      const strength=.42+.5*(built+obj)
      const mix=strength*Math.min(1,(24-near)/12)/(.29+x+y)
      const ax=x*ex/(dx+ex),bx=x-ax,ay=y*ey/(dy+ey),by=y-ay
      const a2=mask[a-1]?a:a-1,b2=mask[b+1]?b:b+1
      const c2=mask[c-w]?c:c-w,d2=mask[d+w]?d:d+w
      for(let k=0;k<3;k++){
        const aligned=((rgba[a*4+k]+rgba[a2*4+k])*ax+(rgba[b*4+k]+rgba[b2*4+k])*bx+
          (rgba[c*4+k]+rgba[c2*4+k])*ay+(rgba[d*4+k]+rgba[d2*4+k])*by)*.5
        rgba[p*4+k]=Math.round(rgba[p*4+k]+mix*(aligned-rgba[p*4+k]*(x+y)))
      }
    }
  }
}
