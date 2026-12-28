// Alpha is kept separate while filtering so large masks need only two bytes per pixel.
function blur(input,out,w,h,r) {
  const span=r*2+1
  for(let y=0;y<h;y++){
    const start=y*w,end=start+w-1
    let sum=input[start]*(r+1)
    for(let x=1;x<=r;x++)sum+=input[Math.min(end,start+x)]
    for(let x=0;x<w;x++){
      out[x*h+y]=sum/span
      sum+=input[Math.min(end,start+x+r+1)]-input[Math.max(start,start+x-r)]
    }
  }
}

// A monotonic queue makes a wide grow/shrink as cheap as a one-pixel shift.
// Transpose on write so the next pass can use the same row operation.
function expand(input,out,w,h,r,grow) {
  const queue=new Uint32Array(w)
  for(let y=0;y<h;y++){
    const start=y*w
    let first=0,last=0,next=start
    for(let x=0;x<w;x++){
      const left=start+x-r,right=Math.min(start+w-1,start+x+r)
      if(first<last&&queue[first]<left)first++
      while(next<=right){
        const value=input[next]
        while(last>first&&(grow?input[queue[last-1]]<=value:input[queue[last-1]]>=value))last--
        queue[last++]=next++
      }
      out[x*h+y]=input[queue[first]]
    }
  }
}

export function filterAlpha(rgba,w,h,px,feather) {
  const radius=Math.min(128,Math.round(Math.abs(px)))
  if(!radius)return
  const a=new Uint8ClampedArray(w*h),b=new Uint8ClampedArray(w*h)
  for(let i=0;i<a.length;i++)a[i]=rgba[4*i+3]
  if(feather){
    // Three boxes approximate a Gaussian with replicated borders.
    for(let i=0;i<3;i++){
      blur(a,b,w,h,radius)
      blur(b,a,h,w,radius)
    }
  }else{
    expand(a,b,w,h,radius,px>0)
    expand(b,a,h,w,radius,px>0)
  }
  rgba.fill(255)
  for(let i=0;i<a.length;i++)rgba[4*i+3]=a[i]
}

// Restrict distance to the original seed. Comparing each neighbor to the
// previous color would walk all the way across a smooth sky-to-water ramp.
export function wandAlpha(rgba,w,h,point,tolerance,contiguous) {
  const x=Math.min(w-1,Math.floor(point.x*w)),y=Math.min(h-1,Math.floor(point.y*h))
  const start=y*w+x,k=start*4
  if(!rgba[k+3])throw Error('Click on a visible color in this layer.')
  const r=rgba[k],g=rgba[k+1],b=rgba[k+2]
  const limit=9*(255*Math.max(0,Math.min(100,tolerance))/100)**2
  const solid=limit*.8
  const alpha=new Uint8ClampedArray(w*h)
  const queue=contiguous?new Uint32Array(w*h):null
  let end=0
  function visit(i) {
    const j=i*4
    if(alpha[i]||!rgba[j+3])return
    const dr=rgba[j]-r,dg=rgba[j+1]-g,db=rgba[j+2]-b
    const red=(r+rgba[j])/510
    const d=(2+red)*dr*dr+4*dg*dg+(3-red)*db*db
    if(d>limit)return
    alpha[i]=d<=solid||tolerance>=100?255:Math.max(1,255*(limit-d)/(limit-solid))
    if(queue)queue[end++]=i
  }
  if(queue){
    visit(start)
    for(let next=0;next<end;next++){
      const i=queue[next],col=i%w
      if(col)visit(i-1)
      if(col<w-1)visit(i+1)
      if(i>=w)visit(i-w)
      if(i+w<alpha.length)visit(i+w)
    }
  }else for(let i=0;i<alpha.length;i++)visit(i)
  return alpha
}
