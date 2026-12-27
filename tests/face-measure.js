import {oklch} from '../lib/points.js'

// Count actual sRGB readback differences, including sub-threshold alpha
// outside the nominal contour. The >2 column discounts one-level rounding.
function counter() {
  return {pixels:0,changed:0,over2:0,squared:0,peak:0,clipped:0}
}
function count(t,before,after,i) {
  t.pixels++
  let peak=0,added=false
  for(let c=i;c<i+3;c++){
    const delta=Math.abs(after[c]-before[c])
    peak=Math.max(peak,delta)
    t.squared+=delta*delta
    if(delta&&(after[c]===0||after[c]===255))added=true
  }
  if(peak)t.changed++
  if(peak>2)t.over2++
  if(added)t.clipped++
  t.peak=Math.max(t.peak,peak)
}

function lab(rgb,space) {
  const [l,c,h]=oklch(rgb,space)
  return [l,c*Math.cos(h),c*Math.sin(h)]
}

function lightAndDistance(bytes,point) {
  const [,a,b]=lab(point.rgb,point.space)
  const light=new Float64Array(bytes.length/4)
  let distance=0
  for(let n=0;n<light.length;n++){
    const [l,u,v]=lab(bytes.subarray(n*4,n*4+3))
    light[n]=l
    distance+=Math.hypot(u-a,v-b)
  }
  return {light,distance}
}

function localSlope(x,y,size) {
  const residual=(a,i)=>a[i]-(a[i-1]+a[i+1]+a[i-size]+a[i+size]+
    a[i-size-1]+a[i-size+1]+a[i+size-1]+a[i+size+1])/8
  let sx=0,sy=0,xx=0,xy=0
  for(let row=1;row<size-1;row++)for(let col=1;col<size-1;col++){
    const i=row*size+col
    const a=residual(x,i),b=residual(y,i)
    sx+=a
    sy+=b
    xx+=a*a
    xy+=a*b
  }
  const n=(size-2)**2
  return xx-sx*sx/n>1e-12?(xy-sx*sy/n)/(xx-sx*sx/n):null
}

export function comparePatch(frames,point,size) {
  const before=frames.base,ref=lightAndDistance(before,point)
  const results={}
  for(const [name,rgba] of Object.entries(frames)){
    if(name==='base')continue
    const stats=counter()
    for(let i=0;i<rgba.length;i+=4)count(stats,before,rgba,i)
    const {light,distance}=lightAndDistance(rgba,point)
    results[name]={...stats,slope:localSlope(ref.light,light,size),
      convergence:ref.distance?1-distance/ref.distance:null}
  }
  return results
}

// COCO labels describe complete people, not just skin. Keep these strata
// separate from the small, manually sampled patches.
export function comparePeople(labels,frames) {
  if(labels.length*4!==frames.base.length)throw Error('Mismatched reference size.')
  const output={}
  for(const key of ['global','limited']){
    const rgba=frames[key]
    if(!rgba)continue
    const groups=[counter(),counter(),counter()]
    for(let i=0;i<labels.length;i++){
      const n=labels[i]
      if(n<=2)count(groups[n],frames.base,rgba,4*i)
    }
    const [background,selected,others]=groups
    output[key]={background,selected,others}
  }
  return output
}
