import {radiusScale} from './optics.js'

const sections=64
const required=42
const contexts=new Map()
const ramp=(a,b,v)=>Math.max(0,Math.min(1,(v-a)/(b-a)))
const median=values=>values.sort((a,b)=>a-b)[Math.floor((values.length-1)/2)]

// Compare several points against a previous repair, in native pixels. Two
// crossing lines can share a point without being the same repair.
export function coveredWire(path,mark,w,h,limit=Infinity){
  if(!mark.enabled||!mark.opacity||!mark.path||mark.path.length<2)return false
  const threshold=Math.min(limit,mark.radius*radiusScale*Math.min(w,h))**2
  let matches=0
  for(const [x,y] of path){
    for(let i=1;i<mark.path.length;i++){
      const [a,b]=mark.path[i-1],[c,d]=mark.path[i]
      const u=(x-a)*w,v=(y-b)*h,dx=(c-a)*w,dy=(d-b)*h
      const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy||1)))
      if((u-dx*t)**2+(v-dy*t)**2<threshold){matches++;break}
    }
  }
  return matches>path.length*.55
}

// Sample by arc length so a pause or a sharp turn cannot dominate the fit.
// Each cross-section needs only the center and two clean banks.
export function wireSpans(path,w,h) {
  const spans=[]
  let length=0
  for(let i=1;i<path.length;i++) {
    const [a,b]=path[i-1],[u,v]=path[i]
    const dx=(u-a)*w,dy=(v-b)*h,len=Math.hypot(dx,dy)
    if(!len)continue
    spans.push({x:a*w-.5,y:b*h-.5,dx:dx/len,dy:dy/len,start:length,end:length+len})
    length+=len
  }
  return {length,spans}
}

function crossSections(path,w,h,radius) {
  const {length,spans}=wireSpans(path,w,h)
  if(length<10*radius || !spans.length)return []
  const reach=Math.max(1.16*radius,radius+.85)
  const points=[]
  let k=0
  for(let i=0;i<sections;i++) {
    const d=length*(i+.5)/sections
    while(spans[k].end<d)k++
    const {x,y,dx,dy,start}=spans[k]
    const u=x+dx*(d-start),v=y+dy*(d-start)
    const rx=Math.abs(reach*dy),ry=Math.abs(reach*dx)
    if(u<rx || v<ry || u+rx>=w-1 || v+ry>=h-1)continue
    for(let j=-1;j<=1;j++) {
      const a=u-j*reach*dy,b=v+j*reach*dx
      points.push({x:Math.floor(a),y:Math.floor(b),fx:a%1,fy:b%1})
    }
  }
  return points
}

// Adjacent snap samples form a short straight row. Copy its bounding
// rectangle once rather than issuing a separate draw for every pixel.
// The three widely spaced signal probes still use individual 2×2 patches.
function gather(image,points,stride) {
  const colorSpace=image.p3?'display-p3':'srgb'
  let ctx=contexts.get(colorSpace)
  if(!ctx) {
    const canvas=document.createElement('canvas')
    canvas.width=sections*6
    canvas.height=2
    ctx=canvas.getContext('2d',{colorSpace,willReadFrequently:true})
    if(!ctx || (image.p3 && ctx.getContextAttributes?.().colorSpace!=='display-p3'))return
    contexts.set(colorSpace,ctx)
  }
  const size=stride+1,width=points.length/stride*size
  const offsets=new Uint32Array(points.length)
  if(ctx.canvas.width<width)ctx.canvas.width=width
  if(ctx.canvas.height<size)ctx.canvas.height=size
  ctx.clearRect(0,0,width,size)
  for(let i=0;i<points.length;i+=stride){
    const a=points[i],b=points[i+stride-1]
    const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),dest=i/stride*size
    const w=Math.abs(a.x-b.x)+2,h=Math.abs(a.y-b.y)+2
    ctx.drawImage(image,x,y,w,h,dest,0,w,h)
    for(let j=i;j<i+stride;j++){
      const p=points[j]
      offsets[j]=4*(dest+p.x-x+(p.y-y)*width)
    }
  }
  return {pixels:ctx.getImageData(0,0,width,size,{colorSpace}).data,step:width*4,offsets}
}

// Both the guide and the repair profile interpolate the same four source
// pixels. Only the profile needs chroma. A missing bank cannot cast a vote.
export function wirePixel(pixels,p,step,fx,fy,max,encode,chroma){
  let light=0,red=0,blue=0
  for(let j=0;j<4;j++){
    const k=p+(j%2)*4+(j>=2?step:0)
    if(pixels[k+3]<max*.99)return null
    const weight=(j%2?fx:1-fx)*(j>=2?fy:1-fy)
    const r=pixels[k],g=pixels[k+1],b=pixels[k+2]
    light+=weight*encode(.25*(r+2*g+b))
    if(chroma){
      const green=encode(g)
      red+=weight*(encode(r)-green)
      blue+=weight*(encode(b)-green)
    }
  }
  return chroma?{light,red,blue}:light
}

export function wireSamples(image,w,h,points,gain=Math.sqrt(Math.max(1,image.scene?.headroom||1)),stride=1) {
  let pixels=image.raw16||image.data,step=w*4,offsets
  if(image.region){
    const {x,y,width,height}=image.region
    step=width*4
    offsets=points.map(p=>p.x<x||p.y<y||p.x+1>=x+width||p.y+1>=y+height?-1:4*(p.x-x+(p.y-y)*width))
  }else if(pixels){
    if(pixels.length!==4*w*h)return []
  }else{
    try{
      const gathered=gather(image,points,stride)
      if(!gathered)return []
      pixels=gathered.pixels
      step=gathered.step
      offsets=gathered.offsets
    }catch{contexts.clear();return []}
  }
  const max=image.raw16?65535:255
  const encode=v=>255*(image.scene?Math.sqrt(v/max)*gain:v/max)
  function sample(i) {
    const {x,y,fx,fy}=points[i]
    if(x<0||y<0||x>=w-1||y>=h-1)return null
    const p=offsets?offsets[i]:4*(x+w*y)
    if(p<0)return null
    return wirePixel(pixels,p,step,fx,fy,max,encode,true)
  }
  return points.map((_,i)=>sample(i))
}

function readSections(image,w,h,points,gain) {
  const samples=wireSamples(image,w,h,points,gain)
  const values=[]
  for(let i=0;i<samples.length;i+=3) {
    const a=samples[i],v=samples[i+1],b=samples[i+2]
    if(!a || !v || !b)continue
    const background=.5*(a.light+b.light)
    values.push({change:background-v.light,background,center:v.light,cost:Math.abs(a.light-b.light),
      red:.5*(a.red+b.red)-v.red,blue:.5*(a.blue+b.blue)-v.blue})
  }
  return values
}

// Fit the offset and light loss on the most consistent two thirds of the
// stroke. The remaining sections often cross edges or unrelated texture.
function estimate(values,gain,preview) {
  if(values.length<required)return
  const selected=values.sort((a,b)=>a.cost-b.cost).slice(0,required)
  // An opaque colored line can match the background's brightness while
  // replacing its color. A scalar transmission estimate cannot undo that.
  const chroma=Math.max(Math.abs(median(selected.map(s=>s.red))),Math.abs(median(selected.map(s=>s.blue))))
  const bias=median(selected.map(s=>s.change))
  const spread=median(selected.map(s=>Math.abs(s.change-bias)))
  const mid=median(selected.map(s=>s.center))
  selected.sort((a,b)=>a.background-b.background)
  const dark=selected.slice(0,required/3),bright=selected.slice(-required/3)
  const difference=key=>median(bright.map(s=>s[key]))-median(dark.map(s=>s[key]))
  const slope=Math.max(0,difference('change')/(difference('background')+7))
  // Opaque wires and clipped backgrounds can have similar colors on most
  // of the trace. Use strip replacement when transmission is ambiguous.
  const room=Math.min(mid,255-mid)-2*Math.abs(bias)
  // A bilinear X-Trans preview can make opaque lines look translucent.
  // Keep only low relative contrast until the full demosaic is available.
  const confidence=preview?1-ramp(.08,.16,Math.abs(bias)/(mid+1)):1
  const weight=confidence*(1-ramp(14,24,Math.abs(bias)))*(1-ramp(.115,.22,slope))*
    (1-ramp(14,28,spread))*ramp(7,18,room)*(1-ramp(18,36,chroma))
  if(weight>0)return [weight,(bias-slope*mid)/(255*gain),slope]
}

// Run only when committing a stroke. Save the fit in sensor units so
// preview, native zoom and export never estimate it on different samples.
export function wireSignal(mark,image) {
  if(!image || !mark?.wireDetail || mark.mode!=='auto' || !mark.path || mark.path.length<2)return
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  if(!(w>=2 && h>=2 && mark.radius>0))return
  if(image.rawPreview && (!image.scene?.xtrans || image.raw16?.length!==4*w*h))return
  const points=crossSections(mark.path,w,h,mark.radius*Math.min(w,h)*radiusScale)
  if(points.length<required*3)return
  const gain=Math.sqrt(Math.max(1,image.scene?.headroom||1))
  return estimate(readSections(image,w,h,points,gain),gain,image.rawPreview)
}
