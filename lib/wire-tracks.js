// One column every four pixels. Each nonzero peak stores signed contrast,
// subpixel position relative to the sample, and estimated width.
export function tracks(peaks,span,cross,vertical){
  const count=span>>2
  const output=[]
  function locate(x,y,sign,tolerance){
    const index=3*x*cross
    let best=-1,error=tolerance
    for(let j=Math.max(5,Math.ceil(y-tolerance-2));j<=Math.min(cross-6,y+tolerance+2);j++){
      const p=index+3*j
      if(peaks[p]*sign<11||peaks[p+2]>5.7)continue
      const diff=Math.abs(j+peaks[p+1]-y)
      if(diff>=error)continue
      best=p
      error=diff
    }
    return best
  }
  function center(p){return (p/3)%cross+peaks[p+1]}
  // Seed on a short, consistent stretch. A single edge cannot start a wire.
  const seeds=[]
  for(let x=8;x<count-8;x+=10){
    for(let j=5;j<cross-5;j++){
      const p=3*(x*cross+j),sign=Math.sign(peaks[p])
      if(!sign||Math.abs(peaks[p])<18||peaks[p+2]>5.7)continue
      const y=center(p)
      let best=10,slope
      for(let k=-16;k<=16;k++){
        const m=k/4
        if(vertical&&Math.abs(m)>=4)continue
        if(locate(x+6,y+m*6,sign,1.3)<0&&locate(x-6,y-m*6,sign,1.3)<0)continue
        let score=0
        for(let dx=-8;dx<=8;dx++){
          const q=locate(x+dx,y+m*dx,sign,1.35)
          if(q>=0)score+=1-.3*Math.abs(center(q)-y-m*dx)
        }
        if(score>best){best=score;slope=m}
      }
      if(slope!==undefined)seeds.push({x,y,sign,slope,score:best})
    }
  }
  // Extend in both directions, fitting a local tangent to recent hits.
  // Keep direction through brief occlusions. Never follow a sharp turn.
  function extend({x,y,slope,sign},dir){
    const hits=[]
    let gap=0
    for(let u=x;u>=0&&u<count;u+=dir){
      const p=locate(u,y,sign,1.6+.045*gap)
      if(p<0){
        if(++gap>24)break
      }else{
        const v=center(p)
        hits.push({u,v,width:peaks[p+2],contrast:Math.abs(peaks[p])})
        const first=hits[Math.max(0,hits.length-16)]
        if(Math.abs(u-first.u)>=7){
          const m=(v-first.v)/(u-first.u)
          if(Math.abs(m-slope)<.24)slope+=.28*(m-slope)
        }
        y+=.38*(v-y)
        gap=0
      }
      y+=dir*slope
    }
    return hits
  }
  // Fit a gently sagging span in coordinates centered on the observations.
  // Test the fit against measured peaks, including gaps, before extending it.
  function curve(samples){
    let x=0,y=0
    for(const p of samples){x+=p.u;y+=p.v}
    x/=samples.length
    y/=samples.length
    let xx=0,xxx=0,xxxx=0,xy=0,xxy=0
    for(const {u,v} of samples){
      const a=u-x,b=v-y,d=a*a
      xx+=d;xxx+=a*d;xxxx+=d*d;xy+=a*b;xxy+=b*d
    }
    const c=(xxy-xxx*xy/xx)/(xxxx-xx*xx/samples.length-xxx*xxx/xx)
    const m=(xy-c*xxx)/xx
    const base=y-c*xx/samples.length
    return {at:u=>base+(u-x)*(m+(u-x)*c),m,c}
  }
  function candidate(samples,sign){
    let fit=curve(samples)
    if(Math.abs(fit.c)>.004||Math.abs(fit.m)>(vertical?3.98:4.2))return
    let points=samples.filter(p=>Math.abs(p.v-fit.at(p.u))<1.05)
    if(points.length<samples.length*.78)return
    fit=curve(points)
    const start=samples[0].u,end=samples.at(-1).u
    const support=[]
    function scan(first,dir){
      let gap=0
      for(let u=first;u>=0&&u<count;u+=dir){
        const v=fit.at(u)
        const p=locate(u,v,sign,1.05)
        if(p<0){
          if(++gap>14&&(u<start||u>end))break
        }else{
          gap=0
          support.push({u,v:center(p),contrast:Math.abs(peaks[p]),width:peaks[p+2]})
        }
      }
    }
    scan(start-1,-1)
    support.reverse()
    scan(start,1)
    if(support.length<minimum*.5)return
    fit=curve(support)
    const first=support[0].u,last=support.at(-1).u
    if(last-first<minimum||support.length<(last-first)*.51)return
    const median=f=>support.map(f).sort((a,b)=>a-b)[support.length>>1]
    const contrast=median(p=>p.contrast),width=median(p=>p.width)
    const deviation=median(p=>Math.abs(p.width-width))
    const residual=median(p=>Math.abs(fit.at(p.u)-p.v))
    // Prefer a continuous narrow trace. Permit longer gaps on a wire
    // spanning the frame, where occlusion by a pole or trees is common.
    const coverage=support.length/(last-first+1)
    const across=last-first>.85*count&&(first<=3||last>=count-4)
    if(contrast<17||deviation>.57||width>4.8||residual>(across?.225:.17))return
    if(coverage<(sign<0?.92:across?.58:.76))return
    const path=[]
    for(let u=first;;u=Math.min(u+8,last)){
      const along=u===first&&first<=2?0:u===last&&last>=count-3?1:(4*u+2.5)/span
      const v=fit.at(along===0?-.625:along===1?(span-2.5)/4:u)
      if(v<0||v>=cross-.5)return
      const point=[along,(v+.5)/cross]
      path.push(vertical?point.reverse():point)
      if(u===last)break
    }
    const radius=Math.max(2,Math.min(6,1.3+width*.8/Math.hypot(1,fit.m/4)))
    const score=support.length*Math.sqrt(contrast)/(1+residual*4+deviation)/Math.sqrt(width)
    return {path,radius,score,support}
  }
  const occupied=new Uint8Array(count*cross)
  const minimum=Math.max(28,Math.floor(.48*count))
  for(const seed of seeds.sort((a,b)=>b.score-a.score).slice(0,500)){
    if(occupied[seed.x*cross+Math.round(seed.y)])continue
    const hits=extend(seed,-1).reverse().slice(0,-1).concat(extend(seed,1))
    if(hits.length<minimum*.5)continue
    const start=hits[0].u,end=hits.at(-1).u
    if(end-start<minimum)continue
    let best=candidate(hits,seed.sign)
    if(!best){
      for(let x=start;x<=end-minimum;x+=Math.floor(minimum/3)){
        const group=hits.filter(p=>p.u>=x&&p.u<=x+minimum)
        if(group.length<minimum*.55)continue
        const line=candidate(group,seed.sign)
        if(line&&(!best||line.score>best.score))best=line
      }
    }
    if(!best)continue
    const {support,...line}=best
    if(support.filter(({u,v})=>occupied[u*cross+Math.round(v)]).length>.2*support.length)continue
    for(const {u,v} of support)occupied.fill(1,u*cross+Math.round(v)-3,u*cross+Math.round(v)+4)
    output.push(line)
  }
  return output
}
