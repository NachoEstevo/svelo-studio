import {coveredWire,wirePixel,wireSamples} from './wire-signal.js'
import {patchPins} from './patch.js'
import {radiusScale} from './optics.js'

const contexts=new Map()
// Capture a bounded sensor crop once, shared by the arc, the short
// fallback and the cable profile. Leave large spans to sparse sampling.
export function wireRegion(image,mark){
  if(!image||image.data||image.raw16||image.rawPreview||mark.path?.length!==2||mark.mode!=='auto')return image
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const [[a,b],[c,d]]=mark.path
  // The profile needs ten pixels beyond the largest 32 px search.
  const x=Math.max(0,Math.floor(w*Math.min(a,c))-42)
  const y=Math.max(0,Math.floor(h*Math.min(b,d))-42)
  const width=Math.min(w,Math.ceil(w*Math.max(a,c))+42)-x
  const height=Math.min(h,Math.ceil(h*Math.max(b,d))+42)-y
  if(width>4096||height>4096||width*height>262144)return image
  const colorSpace=image.p3?'display-p3':'srgb'
  // Reuse the scratch canvas when alternating horizontal and vertical
  // strokes. Its pixels always come from the current source.
  const key=colorSpace+(width>height?'wide':'tall')
  try{
    let ctx=contexts.get(key)
    if(!ctx){
      ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true,colorSpace})
      if(!ctx||image.p3&&ctx.getContextAttributes?.().colorSpace!==colorSpace)return image
      contexts.set(key,ctx)
    }
    if(ctx.canvas.width<width||ctx.canvas.height<height){
      ctx.canvas.width=Math.ceil(width/64)*64
      ctx.canvas.height=Math.ceil(height/64)*64
    }
    ctx.clearRect(0,0,width,height)
    ctx.drawImage(image,x,y,width,height,0,0,width,height)
    const data=ctx.getImageData(0,0,width,height,{colorSpace}).data
    return {width:w,height:h,data,region:{x,y,width,height}}
  }catch{
    contexts.delete(key)
    return image
  }
}
function sample(image,span,count,reach,w,h){
  const {x,y,dx,dy,end}=span
  const stride=2*reach+1
  const pixels=image.raw16||image.data
  if(!pixels){
    // Avoid reading a photo-sized crop for a long diagonal. The existing
    // sparse sampler packs the required scan lines in one small canvas.
    const points=[]
    for(let i=0;i<count;i++){
      const d=end*(i+.5)/count
      for(let j=-reach;j<=reach;j++){
        const a=x+dx*d-dy*j,b=y+dy*d+dx*j
        points.push({x:Math.floor(a),y:Math.floor(b),fx:a%1,fy:b%1})
      }
    }
    const values=wireSamples(image,w,h,points,undefined,stride)
    if(!values.length)return
    return Float32Array.from(values,p=>p?.light??-1)
  }
  const {width,height,x:ox,y:oy}=image.region||{width:w,height:h,x:0,y:0}
  if(pixels.length!==width*height*4)return
  const max=image.raw16?65535:255
  const gain=Math.sqrt(Math.max(1,image.scene?.headroom||1))
  const encode=v=>255*(image.scene?Math.sqrt(v/max)*gain:v/max)
  const light=new Float32Array(count*stride)
  for(let u=0;u<count;u++){
    const d=end*(u+.5)/count
    const cx=x+dx*d-ox,cy=y+dy*d-oy
    for(let j=-reach;j<=reach;j++){
      const a=cx-dy*j,b=cy+dx*j
      const k=u*stride+j+reach
      if(a<0||b<0||a>=width-1||b>=height-1){light[k]=-1;continue}
      const x0=Math.floor(a),y0=Math.floor(b),fx=a-x0,fy=b-y0
      light[k]=wirePixel(pixels,4*(y0*width+x0),4*width,fx,fy,max,encode,false)??-1
    }
  }
  return light
}
export function guide(image,engine,span,radius,w,h,existing=[]){
  const {x,y,dx,dy,end}=span
  const reach=Math.min(32,Math.ceil(radius+end*.045)+5)
  const count=Math.min(96,Math.max(24,Math.ceil(end/5)))
  const light=sample(image,span,count,reach,w,h)
  if(!light)return
  const arc=engine.wireGuide(light,2*reach+1,radius,existing.length>0)
  if(!arc)return
  function trace(base,m,c){
    const path=[]
    for(let i=0;i<=32;i++){
      const t=i/32,d=t*end,u=t*count-.5
      const shift=base+u*(m+c*u)
      path.push([(x+.5+dx*d-dy*shift)/w,(y+.5+dy*d+dx*shift)/h])
    }
    return path
  }
  const unit=Math.min(w,h)*radiusScale
  const path=trace(arc[0],arc[1],arc[2])
  const fitted=Math.min(radius,Math.max(1.19,.57+arc[3]*.56))
  // Both drags can converge on one peak. Follow the other strand only
  // when the original fit duplicates an active repair. Extend the brush
  // to sample beyond its neighbor, within the user's original width.
  const gap=arc[4]
  if(gap>0){
    const taken=points=>existing.some(mark=>mark.mode==='auto'&&mark.wireDetail&&coveredWire(points,mark,w,h,.88))
    if(taken(path)){
      const other=trace(arc[5],arc[6],arc[7])
      if(other.every(([u,v])=>u>=0&&u<=1&&v>=0&&v<=1)&&!taken(other)){
        const outer=Math.min(radius,fitted+gap+.5)
        return {...patchPins(other,w,h,outer),radius:outer/unit,paired:true}
      }
    }
  }
  return {...patchPins(path,w,h,fitted),radius:fitted/unit}
}
