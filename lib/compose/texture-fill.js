// Replace the missing texture with overlapping squares of real image data.
// The smooth repair supplies a color guide. Reject any square touching
// the hole, including the feathered boundary.
export function donors(w,h,mask,r,box){
  const a=r+1,b=r
  const usable=donorCenters(w,h,mask,r,box)
  function valid(p){
    return usable[p]===1
  }
  const pool=[],step=Math.max(1,Math.ceil(Math.sqrt(w*h/24000)))
  for(let y=a;y<h-b;y+=step)for(let x=a;x<w-b;x+=step){
    const p=y*w+x
    if(valid(p))pool.push(p)
  }
  return {valid,pool}
}

// A masked pixel rules out every center within radius r on both axes.
// Slide the vertical window down the mask and track its horizontal runs
// as a difference array. Every proposal is then just one byte lookup.
function donorCenters(w,h,mask,r,box){
  const usable=new Uint8Array(w*h)
  // A one-pixel inset on the top and left keeps the original pool phase.
  if(w<=2*r+1||h<=2*r+1)return usable
  for(let y=r+1;y<h-r;y++)usable.fill(1,y*w+r+1,y*w+w-r)
  const left=box?box.left-box.x:0,top=box?box.top-box.y:0
  const right=box?left+box.w:w,bottom=box?top+box.h:h
  const changes=new Int32Array(w+1)
  function update(y,delta){
    if(y<top||y>=bottom)return
    for(let x=left;x<right;x++){
      if(!mask[y*w+x])continue
      changes[Math.max(0,x-r)]+=delta
      changes[Math.min(w,x+r+1)]-=delta
    }
  }
  const x0=Math.max(0,left-r),x1=Math.min(w,right+r)
  for(let y=top-r;y<Math.min(h,bottom+r);y++){
    update(y+r,1)
    update(y-r-1,-1)
    if(y<0)continue
    let count=0
    for(let x=x0;x<x1;x++){
      count+=changes[x]
      if(count)usable[y*w+x]=0
    }
  }
  return usable
}

export function cells(w,mask,box,size){
  const {w:width,h:height}=box
  const x=box.left-box.x,y=box.top-box.y
  const todo=[]
  for(let j=0;j<height;j+=size)for(let i=0;i<width;i+=size){
    const right=Math.min(width,i+size),bottom=Math.min(height,j+size)
    let count=0
    for(let v=j;v<bottom;v++)for(let u=i;u<right;u++)count+=mask[(y+v)*w+x+u]
    if(count)todo.push({x:x+((i+right)>>1),y:y+((j+bottom)>>1),count})
  }
  // Start with the cells most constrained by the intact photograph.
  return todo.sort((a,b)=>a.count-b.count)
}

function neighborhood(w,h,rgba,mask,filled,p,r){
  const stride=Math.max(2,Math.floor(r/3))
  const sample=[],x=p%w
  let red=0,green=0,blue=0,total=0,noise=0,known=0
  for(let dy=-r;dy<=r;dy+=stride)for(let dx=-r;dx<=r;dx+=stride){
    const q=p+dy*w+dx
    if(q<0||q>=w*h||x+dx<0||x+dx>=w)continue
    const k=q*4,weight=mask[q]?(filled[q] ? .8 : .22):1
    const a=rgba[k],b=rgba[k+1],c=rgba[k+2]
    red+=weight*a;green+=weight*b;blue+=weight*c
    total+=weight
    if((!mask[q]||filled[q])&&x+dx+2<w&&(!mask[q+2]||filled[q+2])){
      noise+=Math.abs(b-rgba[k+9])
      known++
    }
    sample.push((q-p)*4,a,b,c,weight)
  }
  return {sample,red,green,blue,total,noise:known?noise/known:0}
}

// Compare low-frequency color and the local variation measured two pixels
// apart. Include previously filled overlaps so adjacent squares can use a
// common offset. Stop evaluating a weak candidate once it cannot win.
function choose(rgba,guide,candidates,seed,unit){
  const {sample,red,green,blue,total,noise}=guide
  const {pool,valid}=candidates
  let best=Infinity,offset=0,bias
  function evaluate(q){
    let dr=red,dg=green,db=blue,cost=0,detail=0
    for(let i=0;i<sample.length;i+=5){
      const k=q*4+sample[i],weight=sample[i+4]
      const a=rgba[k],b=rgba[k+1],c=rgba[k+2]
      dr-=weight*a;dg-=weight*b;db-=weight*c
      const u=a-sample[i+1],v=b-sample[i+2],z=c-sample[i+3]
      cost+=weight*(u*u+v*v+z*z)
      if(cost>best*2)return
      detail+=Math.abs(b-rgba[k+9])
    }
    const delta=detail*5/sample.length-noise
    cost-=.48*(dr*dr+dg*dg+db*db)/total
    cost+=total*(delta<0?24:3)*delta*delta
    if(cost<best){
      best=cost
      offset=q
      const clamp=n=>Math.max(-unit*42,Math.min(unit*42,.72*n/total))
      bias=[clamp(dr),clamp(dg),clamp(db)]
    }
  }
  for(const q of seed.neighbors)if(valid(q))evaluate(q)
  const samples=Math.min(pool.length,420)
  for(let i=0;i<samples;i++){
    seed.state=(Math.imul(seed.state,1664525)+1013904223)>>>0
    evaluate(pool[Math.floor((i+seed.state/4294967296)*pool.length/samples)])
  }
  return {offset,bias}
}

// Save just the fine grain of the first repair. Blending overlapping
// tiles can otherwise smooth high-frequency texture in the interior.
function grain(w,rgba,mask,box,unit){
  const detail=new Int16Array(box.w*box.h*3)
  const origin=(box.top-box.y)*w+box.left-box.x
  const limit=unit*9
  for(let y=0,j=0;y<box.h;y++)for(let x=0;x<box.w;x++,j+=3){
    const i=origin+y*w+x
    if(!mask[i]||!mask[i+1]||!mask[i-1]||!mask[i+w]||!mask[i-w])continue
    for(let c=0;c<3;c++){
      const k=i*4+c
      const low=(rgba[k-4]+rgba[k+4]+rgba[k-4*w]+rgba[k+4*w])*.25
      detail[j+c]=Math.round(.68*Math.max(-limit,Math.min(limit,rgba[k]-low)))
    }
  }
  return ()=>{
    for(let y=0,j=0;y<box.h;y++)for(let x=0;x<box.w;x++,j+=3){
      const k=(origin+y*w+x)*4
      for(let c=0;c<3;c++)if(detail[j+c]){
        rgba[k+c]=Math.max(0,Math.min(255*unit,rgba[k+c]+detail[j+c]))
      }
    }
  }
}

export function fillTexture(w,h,rgba,mask,box,count){
  if(count<256)return
  const size=Math.max(8,Math.min(52,Math.round(Math.sqrt(count)/9)))
  const r=Math.ceil(.82*size)
  const candidates=donors(w,h,mask,r+2,box)
  if(!candidates.pool.length)return
  const unit=rgba.BYTES_PER_ELEMENT===1?1:257
  const filled=new Uint8Array(w*h),seed={state:17,neighbors:[]}
  const restore=grain(w,rgba,mask,box,unit)
  const shifts=new Map()
  for(const {x,y} of cells(w,mask,box,size)){
    const p=y*w+x
    seed.neighbors=[]
    for(const delta of [-1,1,-w,w]){
      const shift=shifts.get(p+size*delta)
      if(shift!==undefined)seed.neighbors.push(p+shift)
    }
    const guide=neighborhood(w,h,rgba,mask,filled,p,r)
    const {offset,bias}=choose(rgba,guide,candidates,seed,unit)
    if(!bias)continue
    const shift=offset-p
    shifts.set(p,shift)
    for(let v=Math.max(0,y-r);v<=Math.min(h-1,y+r);v++){
      for(let u=Math.max(0,x-r);u<=Math.min(w-1,x+r);u++){
        const i=v*w+u
        if(!mask[i])continue
        const d=Math.max(Math.abs(x-u),Math.abs(y-v))
        const a=Math.min(1,(r+1-d)/(.42*size))
        // Ease the transition into the smooth repair near fine contours.
        const border=mask[i-3]&&mask[i+3]&&mask[i-3*w]&&mask[i+3*w]?1:.28
        const blend=border*(filled[i]?a*a/(1+a*a):a)
        for(let c=0;c<3;c++){
          const k=i*4+c,src=rgba[k+4*shift]+bias[c]
          const value=rgba[k]+blend*(src-rgba[k])
          rgba[k]=Math.max(0,Math.min(255*unit,Math.round(value)))
        }
        if(a===1)filled[i]=1
      }
    }
  }
  restore()
}
