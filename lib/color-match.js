import {clamp} from './settings.js'

// Estimate the cast in each tonal range. Downweight strongly colored objects
// and near-clipped pixels so a red shirt has less influence than a gray wall.
export function matchProfile(rgba) {
  const histogram=new Uint32Array(256)
  const zones=[0,.5,1].map(center=>({center,r:0,b:0,weight:0}))
  let count=0,shadows=0,highlights=0,chroma=0
  for(let i=0;i<rgba.length;i+=4){
    if(rgba[i+3]<224)continue
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2]
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),span=hi-lo
    const y=(.2126*r+.7152*g+.0722*b)/255
    histogram[Math.round(255*y)]++
    count++
    if(lo===0)shadows++
    if(hi===255)highlights++
    chroma+=Math.min(span,100)
    const confidence=Math.min(1,lo/16,(255-hi)/16)/(1+(span/48)**2)
    for(const zone of zones){
      const weight=confidence*Math.max(0,1-2*Math.abs(y-zone.center))**2
      zone.r+=(r-g)*weight
      zone.b+=(b-g)*weight
      zone.weight+=weight
    }
  }
  if(!count)throw Error('Choose a photo with visible, opaque pixels.')
  const tones=[.05,.25,.5,.75,.95].map(q=>{
    let sum=0
    for(let i=0;i<256;i++){
      sum+=histogram[i]
      if(sum>=count*q)return i/255
    }
  })
  const palette=zones.map(({r,b,weight})=>{
    const divisor=Math.max(weight,count*.015)
    return [r/divisor,b/divisor]
  })
  return {tones,palette,chroma:chroma/count,shadows:shadows/count,highlights:highlights/count}
}

// Keep black and white fixed. Merge crowded quantiles, limit contrast
// compression and keep a monotone map even for a nearly flat reference.
function toneMap(source,target){
  const knots=[[0,0]]
  for(let i=0;i<source.length;i++){
    const x=source[i]
    const [u,v]=knots.at(-1)
    if(x-u<.055||x>.945)continue
    const delta=clamp(.8*(target[i]-x),-.14,.14)
    const y=clamp(x+delta,Math.max(v+.45*(x-u),1-1.9*(1-x)),Math.min(v+1.9*(x-u),1-.45*(1-x)))
    knots.push([x,y])
  }
  knots.push([1,1])
  return knots
}

function matchedCurve(original,samples,knots,t){
  if(knots.every(([x,y])=>x===y))return original
  const points=original.slice()
  // Add control points along the engine's existing spline. Keep hand-placed
  // knots, the editor's point limit and the individual RGB channels intact.
  for(const x of [.5,.25,.75,.125,.875]){
    if(points.length<24&&!points.some(([u])=>Math.abs(x-u)<.05))
      points.push([x,samples[x*(samples.length-1)]])
  }
  return points.sort(([x],[u])=>x-u).map(([x,y])=>{
    const i=knots.findIndex(([u])=>u>=y)
    if(i<=0)return [x,y]
    const [a,b]=knots[i-1],[c,d]=knots[i]
    return [x,y+t*(b+(d-b)*(y-a)/(c-a)-y)]
  })
}

// Add colors in opponent coordinates, avoiding hue wrap and allowing a
// complementary reference to cancel a previous grade instead of replacing it.
function tint(original,source,target,t,limit){
  const [h,s,l]=original
  const dr=target[0]-source[0],db=target[1]-source[1]
  const span=Math.max(dr,db,0)-Math.min(dr,db,0)
  if(!span)return original
  const gain=t*Math.min(limit/span,.72/(.42*255/100))
  const channel=k=>s*clamp(Math.abs((h/60+k)%6-3)-1,0,1)
  const r=channel(0)+gain*dr,g=channel(4),b=channel(2)+gain*db
  const hi=Math.max(r,g,b),width=hi-Math.min(r,g,b)
  const strength=Math.min(100,Math.round(width))
  if(!strength)return [h,0,l]
  const hue=hi===r?(g-b)/width:hi===g?2+(b-r)/width:4+(r-g)/width
  return [Math.round(60*hue+360)%360,strength,l]
}

export function colorMatch(base,samples,source,reference,amount,mode='both'){
  const t=clamp(amount/100,0,1)
  if(!t)return {}
  const patch={}
  if(mode!=='palette'){
    const curve=matchedCurve(base.curves[0],samples,toneMap(source.tones,reference.tones),t)
    patch.curves=[curve,...base.curves.slice(1)]
  }
  if(mode!=='tone'){
    patch.grading=base.grading.map((zone,i)=>tint(zone,source.palette[i],reference.palette[i],t,i===1?28:16))
    const delta=(reference.chroma-source.chroma)/Math.max(18,source.chroma)
    patch.saturation=clamp(base.saturation+Math.round(t*clamp(70*delta,-60,24)),-100,100)
  }
  return patch
}


// Reclaim headroom only at the affected end. Keep the requested amount
// and hue, even when the reference has a very different dynamic range.
export function protectMatch(changes,source,candidate,amount,mode){
  const lift=candidate.shadows-source.shadows>.005
  const roll=candidate.highlights-source.highlights>.005
  if(!lift&&!roll)return null
  const step=.04*amount/100
  if(mode!=='palette'){
    const [master,...channels]=changes.curves
    const curve=master.map(([x,y])=>[x,(lift?step:0)+y*(1-step*(lift+roll))])
    return {...changes,curves:[curve,...channels]}
  }
  const grading=changes.grading.map(([h,s,l],i)=>{
    const delta=i===0&&lift?1:i===2&&roll?-1:0
    return [h,s,clamp(l+delta*Math.ceil(step*400),-100,100)]
  })
  return {...changes,grading}
}
