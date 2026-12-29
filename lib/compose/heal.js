// Work in native channel values throughout, including 16-bit documents.
function boundary(w,h,mask) {
  let l=w,t=h,r=-1,b=-1
  const ring=[]
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
    if(mask[i]){
      l=Math.min(l,x);r=Math.max(r,x)
      t=Math.min(t,y);b=Math.max(b,y)
    }else if((x&&mask[i-1])||(x<w-1&&mask[i+1])||(y&&mask[i-w])||(y<h-1&&mask[i+w])){
      ring.push(i)
    }
  }
  if(!ring.length) return null
  const n=Math.min(256,ring.length)
  const samples=Int32Array.from({length:n},(_,i)=>ring[Math.floor((i+.5)*ring.length/n)])
  return {l:l-1,r:r+1,t:t-1,b:b+1,samples}
}

// Compare RGB differences after removing their mean. A translated ramp has
// a constant offset. A shift across a line or out of phase with a pattern
// leaves large residuals even when the average colors happen to agree.
function score(data,samples,stride,offset,mask) {
  let red=0,green=0,blue=0,sum=0,n=0
  for(let i=0;i<samples.length;i++){
    const p=samples[i],q=p+offset
    if(mask&&mask[q])continue
    const a=p*stride,b=q*stride
    const dr=data[a]-data[b],dg=data[a+1]-data[b+1],db=data[a+2]-data[b+2]
    red+=dr;green+=dg;blue+=db
    sum+=dr*dr+dg*dg+db*db
    n++
  }
  if(n<samples.length*.25)return Infinity
  const bias=(red*red+green*green+blue*blue)/n
  // Prefer similarly exposed donors over distant flat highlights or shadows.
  return (Math.max(0,sum-bias)+(mask?0:.015*bias))/(3*n)
}

// Require the whole translated box including its boundary to clear the
// selection. Search with a bounded grid, retaining pixel precision along
// the axes for regular textures and long horizontal or vertical edges.
function donor(w,h,data,box,stride) {
  const {l,r,t,b,samples}=box
  const left=-l,right=w-1-r,top=-t,bottom=h-1-b
  const dx=r-l,dy=b-t
  let best=Infinity,x=0,y=0
  function check(u,v) {
    if(Math.abs(u)<=dx&&Math.abs(v)<=dy)return
    const cost=score(data,samples,stride,v*w+u,null)*(1+.05*(u*u+v*v)/(dx*dx+dy*dy))
    if(cost<best||(cost===best&&u*u+v*v<x*x+y*y)){
      best=cost;x=u;y=v
    }
  }
  const step=Math.max(1,Math.ceil(Math.sqrt((right-left+1)*(bottom-top+1)/16000)))
  for(let u=left;u<=right;u++)check(u,0)
  for(let v=top;v<=bottom;v++)check(0,v)
  for(let v=top;v<=bottom;v+=step)for(let u=left;u<=right;u+=step)check(u,v)
  if(step>1&&best>0){
    const cx=x,cy=y
    for(let v=Math.max(top,cy-step);v<=Math.min(bottom,cy+step);v++){
      for(let u=Math.max(left,cx-step);u<=Math.min(right,cx+step);u++)check(u,v)
    }
  }
  return {offset:x+y*w,cost:best}
}

function direction(w,h,data,mask,box,stride) {
  const {l,r,t,b,samples}=box
  const mx=Math.min(32,l,w-1-r),my=Math.min(32,t,h-1-b)
  let cost=Infinity,x=1,y=0
  for(let v=0;v<=my;v++)for(let u=v?-mx:1;u<=mx;u++){
    const shift=v*w+u
    let error=score(data,samples,stride,shift,mask)+score(data,samples,stride,-shift,mask)
    // A single pixel can miss a shallow edge crossing. Check the same
    // direction farther out before treating it as a continuous contour.
    const reach=Math.min(8,u?Math.floor(mx/Math.abs(u)):8,v?Math.floor(my/v):8)
    if(reach>1)error+=score(data,samples,stride,shift*reach,mask)+score(data,samples,stride,-shift*reach,mask)
    const value=error*.5*(1+.01*(v*v+u*u))
    if(value<cost){cost=value;x=u;y=v}
  }
  return {offset:y*w+x,cost}
}

// Walk each run just once. Even with disjoint holes or a long stride,
// both endpoints are always original pixels outside the mask.
function interpolate(w,data,mask,box,stride,offset) {
  const {l,r,t,b}=box
  for(let y=t+1;y<b;y++)for(let p=y*w+l+1;p<y*w+r;p++){
    if(!mask[p]||mask[p-offset])continue
    let end=p+offset
    while(mask[end])end+=offset
    const start=p-offset
    for(let i=p;i<end;i+=offset){
      const f=(i-start)/(end-start)
      for(let c=0;c<3;c++){
        data[i*stride+c]=Math.round((1-f)*data[start*stride+c]+f*data[end*stride+c])
      }
    }
  }
}

// Extend the color correction from known pixels into the hole. Reduce
// only valid differences, then expand from coarse to fine with bilinear
// interpolation. This keeps high-frequency detail from the donor intact.
function extend(level,w,h) {
  const cols=Math.ceil(w/2),rows=Math.ceil(h/2)
  const coarse=new Float32Array(cols*rows*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,j=((y>>1)*cols+(x>>1))*4
    if(!level[i+3])continue
    for(let c=0;c<3;c++)coarse[j+c]+=level[i+c]
    coarse[j+3]++
  }
  let missing=false
  for(let i=0;i<coarse.length;i+=4){
    if(!coarse[i+3])missing=true
    else for(let c=0;c<3;c++)coarse[i+c]/=coarse[i+3]
  }
  if(missing&&(cols>1||rows>1))extend(coarse,cols,rows)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4
    if(level[i+3])continue
    const a=x>>1,b=y>>1
    const u=Math.max(0,Math.min(cols-1,a+(x%2?1:-1)))
    const v=Math.max(0,Math.min(rows-1,b+(y%2?1:-1)))
    for(let c=0;c<3;c++){
      level[i+c]=(9*coarse[(b*cols+a)*4+c]+3*coarse[(b*cols+u)*4+c]+
        3*coarse[(v*cols+a)*4+c]+coarse[(v*cols+u)*4+c])/16
    }
  }
}

function transfer(w,data,mask,box,stride,offset) {
  const {l,r,t,b}=box
  const width=r-l+1,height=b-t+1
  const correction=new Float32Array(width*height*4)
  const max=data.BYTES_PER_ELEMENT===1?255:65535
  for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
    const p=y*w+x,i=((y-t)*width+x-l)*4
    if(mask[p])continue
    for(let c=0;c<3;c++)correction[i+c]=data[p*stride+c]-data[(p+offset)*stride+c]
    correction[i+3]=1
  }
  extend(correction,width,height)
  for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
    const p=y*w+x,i=((y-t)*width+x-l)*4
    if(!mask[p])continue
    for(let c=0;c<3;c++){
      const value=data[(p+offset)*stride+c]+correction[i+c]
      data[p*stride+c]=Math.max(0,Math.min(max,Math.round(value)))
    }
  }
}

// When no single translation fits, compare the two known endpoints of
// each chord. Short, consistent crossings carry more weight. Walk runs
// once per direction so large holes cost linear time in the box area.
function reconstruct(w,h,data,mask,box,stride,patch) {
  const {l,r,t,b}=box
  const width=r-l+1
  const sums=new Float32Array(width*(b-t+1)*4)
  const unit=data.BYTES_PER_ELEMENT===1?1:257
  const directions=[[1,0],[0,1],[1,1],[-1,1],[2,1],[-2,1],[1,2],[-1,2],
    [3,1],[-3,1],[1,3],[-1,3],[2,3],[-2,3],[3,2],[-3,2]]
  for(const [u,v] of directions){
    if(Math.abs(u)>Math.min(l+1,w-r)||v>Math.min(t+1,h-b))continue
    const shift=v*w+u,length=Math.hypot(u,v)
    for(let y=t+1;y<b;y++)for(let p=y*w+l+1;p<y*w+r;p++){
      if(!mask[p]||mask[p-shift])continue
      const start=p-shift
      let end=p+shift
      while(mask[end])end+=shift
      let error=3*(12*unit)**2
      for(let c=0;c<3;c++)error+=(data[start*stride+c]-data[end*stride+c])**2
      const steps=(end-start)/shift
      let i=((y-t)*width+p-y*w-l)*4
      for(let k=1;k<steps;k++,i+=4*(v*width+u)){
        const f=k/steps
        const distance=length*length*k*(steps-k)
        const weight=unit*unit/(error*distance*distance)
        for(let c=0;c<3;c++){
          sums[i+c]+=weight*((1-f)*data[start*stride+c]+f*data[end*stride+c])
        }
        sums[i+3]+=weight
      }
    }
  }
  for(let y=t+1;y<b;y++)for(let x=l+1;x<r;x++){
    const p=y*w+x,i=((y-t)*width+x-l)*4
    if(!mask[p])continue
    const q=(p+patch.offset)*stride
    for(let c=0;c<3;c++){
      let value=sums[i+c]/sums[i+3]
      // Carry over fine grain without transplanting an unmatched object.
      // Limit strong donor edges to 12 levels in 8-bit equivalents.
      if(patch.offset){
        const a=q+c,row=w*stride
        const mean=(data[a-stride]+data[a+stride]+data[a-row]+data[a+row])/4
        const scale=12*unit
        value+=scale*Math.tanh((data[a]-mean)/scale)
      }
      data[p*stride+c]=Math.max(0,Math.min(255*unit,Math.round(value)))
    }
  }
}

export function heal(width,height,rgba,mask) {
  const box=boundary(width,height,mask)
  if(!box)return
  const {l,r,t,b}=box
  if(l<0||r>=width||t<0||b>=height)throw Error('Leave a border around the selection.')
  const stride=rgba.length/(width*height)
  const patch=donor(width,height,rgba,box,stride)
  const line=direction(width,height,rgba,mask,box,stride)
  if(line.cost===0||(patch.offset&&line.cost<patch.cost*.18)){
    interpolate(width,rgba,mask,box,stride,line.offset)
  }else if(!patch.offset||patch.cost>line.cost*.5){
    reconstruct(width,height,rgba,mask,box,stride,patch)
  }else{
    transfer(width,rgba,mask,box,stride,patch.offset)
  }
  // Exact ramps, edges and repeated patterns already have a matching fill.
  return {exact:line.cost===0||patch.cost===0}
}
