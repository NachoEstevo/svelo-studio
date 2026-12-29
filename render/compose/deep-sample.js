import {convert,grade,linear} from './deep-color.js'

// Accumulate premultiplied linear taps. A transparent neighbor's hidden RGB
// must never leak into reconstructed pixels at a cutout edge.
function tap(out,frame,index,weight,alphaOnly){
  const {pixels,max}=frame
  const a=weight*pixels[index+3]/max
  if(!a)return
  out[3]+=a
  if(alphaOnly)return
  const factor=max===255?257:1
  out[0]+=a*linear[pixels[index]*factor]
  out[1]+=a*linear[pixels[index+1]*factor]
  out[2]+=a*linear[pixels[index+2]*factor]
}

function bilinear(out,frame,u,v,alphaOnly=false){
  const {width,height}=frame
  const x=Math.max(0,Math.min(width-1,u*width-.5)),y=Math.max(0,Math.min(height-1,v*height-.5))
  const ix=Math.floor(x),iy=Math.floor(y),dx=x-ix,dy=y-iy
  const i=4*(iy*width+ix)
  out[0]=out[1]=out[2]=out[3]=0
  tap(out,frame,i,(1-dx)*(1-dy),alphaOnly)
  if(dx)tap(out,frame,i+4,dx*(1-dy),alphaOnly)
  if(dy)tap(out,frame,i+4*width,(1-dx)*dy,alphaOnly)
  if(dx&&dy)tap(out,frame,i+4*width+4,dx*dy,alphaOnly)
}

function fill(color){
  const value=Number.parseInt(color.slice(1),16)
  return [linear[(value>>16)*257],linear[((value>>8)&255)*257],linear[(value&255)*257],1]
}

// Exact sample centers need no filtering. Read original channel codes
// directly, including partially transparent pixels and off-canvas offsets.
function direct(layer,frame,left,top,colorSpace){
  const {pixels,width,height,max}=frame
  const adjusted=layer.brightness||layer.contrast||layer.saturation
  const factor=max===255?257:1
  return (out,x,y)=>{
    x-=left
    y-=top
    if(x<0||x>=width||y<0||y>=height)return false
    const i=4*(y*width+x)
    if(!pixels[i+3])return false
    out[3]=pixels[i+3]/max
    out[0]=linear[pixels[i]*factor]
    out[1]=linear[pixels[i+1]*factor]
    out[2]=linear[pixels[i+2]*factor]
    if(colorSpace!==frame.colorSpace)convert(out,colorSpace)
    if(adjusted)grade(out,layer)
    return true
  }
}

export function sampler(layer,sources,{sx,sy,colorSpace}){
  const image=sources.get(layer.asset),mask=sources.get(layer.mask)
  const solid=image?null:fill(layer.color)
  const sourceSpace=image?.colorSpace||'srgb'
  const angle=layer.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const w=layer.width*layer.scale,h=layer.height*layer.scale
  if(image&&!mask&&!layer.rotation&&!layer.flipX&&!layer.flipY&&w*sx===image.width&&h*sy===image.height){
    const left=layer.x*sx-image.width/2,top=layer.y*sy-image.height/2
    if(Number.isInteger(left)&&Number.isInteger(top))return direct(layer,image,left,top,colorSpace)
  }
  const ax=(layer.flipX?-1:1)/w,ay=(layer.flipY?-1:1)/h
  const adjusted=layer.brightness||layer.contrast||layer.saturation
  const sample=new Float64Array(4),coverage=new Float64Array(4)
  const footprint=Math.max((image?.width||0)/w,(image?.height||0)/h,(mask?.width||0)/w,(mask?.height||0)/h)
  const steps=Math.min(8,Math.max(1,Math.ceil(footprint/Math.min(sx,sy)-1e-8)))
  const halfU=(Math.abs(c/sx)+Math.abs(s/sy))/(2*w),halfV=(Math.abs(s/sx)+Math.abs(c/sy))/(2*h)
  return function read(out,x,y){
    const dx=(x+.5)/sx-layer.x,dy=(y+.5)/sy-layer.y
    const u=(dx*c+dy*s)*ax+.5,v=(dy*c-dx*s)*ay+.5
    const du=Math.min(u,1-u),dv=Math.min(v,1-v)
    if(du<=-halfU||dv<=-halfV)return false
    // Use extra subpixel samples at transformed boundaries. Interior pixels
    // at native resolution need only one lookup per source and mask.
    const n=du+1e-10<halfU||dv+1e-10<halfV?Math.max(4,steps):steps
    out[0]=out[1]=out[2]=out[3]=0
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const ox=((i+.5)/n-.5)/sx,oy=((j+.5)/n-.5)/sy
      const a=u+(ox*c+oy*s)*ax,b=v+(oy*c-ox*s)*ay
      if(a<0||a>=1||b<0||b>=1)continue
      if(image)bilinear(sample,image,a,b)
      if(mask)bilinear(coverage,mask,a,b,true)
      const pixel=solid||sample,weight=mask?coverage[3]:1
      for(let k=0;k<4;k++)out[k]+=pixel[k]*weight
    }
    if(!out[3])return false
    if(layer.type==='adjustment'){
      out[3]/=n*n
      return true
    }
    for(let k=0;k<3;k++)out[k]/=out[3]
    out[3]/=n*n
    if(sourceSpace!==colorSpace)convert(out,colorSpace)
    if(adjusted)grade(out,layer)
    return true
  }
}

export function typeSampler(layer,frame,colorSpace){
  if(!frame)throw Error('Missing text overlay. Reopen the composition.')
  return direct(layer,{...frame,colorSpace:'srgb',max:255},frame.left,frame.top,colorSpace)
}
