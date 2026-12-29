// Follow horizontal structure across an upright subject (or transpose for
// wide occlusions). Restrict both boundary profiles to intact image pixels.
export function continueEdges(rgba,mask,box,unit) {
  const {width:w,height:h}=box
  const rows=box.h>=box.w,step=rows?1:w,stride=rows?w:1
  const length=rows?box.h:box.w,span=rows?box.w:box.h
  const left=box.left-box.x,top=box.top-box.y
  const start=top*w+left,offset=rows?left:top,limit=rows?w:h
  const first=new Int32Array(length),last=new Int32Array(length)
  const a=new Float32Array(3*length),b=new Float32Array(3*length)
  for(let j=0;j<length;j++){
    const base=start+j*stride
    let i=0,k=span-1
    while(i<span&&!mask[base+i*step])i++
    if(i===span||i+offset<3)continue
    while(!mask[base+k*step])k--
    if(k+offset+3>=limit)continue
    // A gap with room for a full three-pixel profile is a separate
    // boundary. Never bridge two repairs across a visible bystander.
    let gap=0
    for(let x=i+1;x<k&&gap<3;x++)gap=mask[base+x*step]?0:gap+1
    if(gap>=3)continue
    first[j]=i
    last[j]=k+1
    const l=(base+(i-1)*step)*4,r=(base+(k+1)*step)*4,s=4*step
    for(let c=0;c<3;c++){
      a[3*j+c]=(rgba[l+c]*2+rgba[l-s+c]+rgba[l-2*s+c])*.25
      b[3*j+c]=(rgba[r+c]*2+rgba[r+s+c]+rgba[r+2*s+c])*.25
    }
  }
  // Search for opposite displacements around the midpoint. Penalize
  // steeper slopes so repetitive marks prefer the shortest continuation.
  function profileCost(j,d){
    let cost=0
    for(let u=j-3;u<=j+3;u++){
      if(!last[u-d]||!last[u+d])return Infinity
      for(let c=0;c<3;c++)cost+=Math.abs(a[3*(u-d)+c]-b[3*(u+d)+c])
    }
    return cost/(unit*21)+Math.abs(d)*2
  }
  const offsets=new Int32Array(length),costs=new Float32Array(length)
  // Slide the seven-row window once per slope. RGB profiles are
  // quarter-integers, so the rolling sum remains exact even on 16-bit data.
  const best=new Float64Array(length).fill(Infinity)
  const ring=new Float64Array(7)
  for(let d=-8;d<=8;d++){
    const penalty=Math.abs(d)
    let sum=0,valid=0
    for(let u=penalty;u<length-penalty;u++){
      if(!last[u-d]||!last[u+d]){
        sum=valid=0
        continue
      }
      const l=3*(u-d),r=3*(u+d)
      const delta=Math.abs(a[l]-b[r])+Math.abs(a[l+1]-b[r+1])+Math.abs(a[l+2]-b[r+2])
      if(valid>=7)sum-=ring[u%7]
      sum+=delta
      ring[u%7]=delta
      if(++valid<7)continue
      const j=u-3
      if(!last[j]||Math.round((last[j]-first[j])*.2)<penalty)continue
      const cost=sum/(unit*21)+penalty*2
      if(cost<best[j]){
        best[j]=cost
        offsets[j]=d
        costs[j]=cost
      }
    }
  }
  for(let j=3;j<length-3;j++)if(!Number.isFinite(best[j]))costs[j]=Infinity
  const confidence=new Uint8Array(box.w*box.h)
  const color=new Float64Array(3)
  for(let j=3;j<length-3;j++){
    if(!last[j])continue
    const x0=first[j],x1=last[j]
    // A change of slope inside a single thin stripe would break it in two.
    // Trust the local median instead of one noisy scan line.
    const prev=offsets[j-1],next=offsets[j+1]
    const d=Math.max(Math.min(prev,next),Math.min(offsets[j],Math.max(prev,next)))
    const cost=d===offsets[j]?costs[j]:profileCost(j,d)
    const alpha=.93/(1+(cost/65)**2)
    if(alpha<.08)continue
    const base=start+j*stride
    for(let i=x0;i<x1;i++){
      const p=base+i*step
      if(!mask[p])continue
      const t=(i+1-x0)/(x1+1-x0)
      const y=j-2*d*t
      const u=Math.floor(y),v=u+2*d,f=y-u
      if(u<0||v<0||!last[u]||!last[v]||!last[u+1]||!last[v+1])continue
      // Check local agreement again along the projected line. A matching
      // window can still hide a different foreground color on one side.
      let mismatch=0
      for(let c=0;c<3;c++){
        const l=3*u+c,r=3*v+c
        const from=a[l]+f*(a[l+3]-a[l]),to=b[r]+f*(b[r+3]-b[r])
        color[c]=from*(1-t)+to*t
        mismatch+=Math.abs(from-to)*(c===1?.5:.25)
      }
      const weight=alpha/(1+(mismatch/(65*unit))**2)
      confidence[rows?j*box.w+i:i*box.w+j]=Math.round(255*weight)
      for(let c=0;c<3;c++){
        rgba[p*4+c]=Math.round(rgba[p*4+c]*(1-weight)+weight*color[c])
      }
    }
  }
  return confidence
}
