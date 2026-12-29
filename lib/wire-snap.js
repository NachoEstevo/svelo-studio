import {wireSamples,wireSpans} from './wire-signal.js'
import {patchPins} from './patch.js'
import {radiusScale} from './optics.js'

// A cable is a narrow excursion with a similar background on BOTH sides.
// Reject step edges, multiple peaks and centers outside the original brush.
function center(row,radius) {
  if(row.some(p=>!p))return
  const left=row[0].light,right=row.at(-1).light
  const delta=row.map(p=>p.light-(left+right)/2)
  const peak=delta.reduce((a,b)=>Math.abs(a)>Math.abs(b)?a:b)
  const contrast=Math.abs(peak)
  if(contrast<8||Math.abs(left-right)>contrast*.45)return
  const middle=(row.length-1)/2
  let start,end,mass=0,sum=0
  for(let i=1;i<row.length-1;i++) {
    const value=delta[i]/peak
    if(value<-.35)return
    if(value<.25)continue
    if(end!==undefined&&i>end+1)return
    start??=i
    end=i
    mass+=value
    sum+=(i-middle)*value
  }
  const shift=sum/mass
  if(!mass||Math.abs(shift)>radius||end-start>radius*1.5)return
  return {shift,sign:Math.sign(peak)}
}

// Sample at equal distances. Carry the original vertices forward so a
// rejected region or sharp corner never turns into a shortcut.
export function snapWire(mark,image) {
  if(!image||image.rawPreview||mark.mode!=='auto'||mark.path?.length<2)return
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const radius=mark.radius*radiusScale*Math.min(w,h)
  if(!(radius>=1&&radius<=8))return
  const {length,spans}=wireSpans(mark.path,w,h)
  if(length<Math.max(24,10*radius))return
  const count=Math.min(96,Math.max(9,Math.ceil(length/7)))
  const reach=Math.ceil(radius)+2,points=[],rows=[]
  let k=0
  for(let i=0;i<count;i++){
    const distance=length*(i+.5)/count
    while(spans[k].end<distance)k++
    const {x,y,dx,dy,start}=spans[k]
    const u=x+dx*(distance-start),v=y+dy*(distance-start)
    if(u<reach||v<reach||u+reach>=w-1||v+reach>=h-1)continue
    rows.push({i,offset:points.length})
    for(let j=-reach;j<=reach;j++){
      const a=u-dy*j,b=v+dx*j
      points.push({x:Math.floor(a),y:Math.floor(b),fx:a%1,fy:b%1})
    }
  }
  if(rows.length<count*.55)return
  const pixels=wireSamples(image,w,h,points)
  if(!pixels.length)return
  const hits=Array(count).fill(null)
  let vote=0
  for(const {i,offset} of rows){
    const hit=center(pixels.slice(offset,offset+2*reach+1),radius)
    if(hit){hits[i]=hit;vote+=hit.sign}
  }
  if(Math.abs(vote)<count*.55)return
  // Require neighboring evidence of the same polarity. Median filtering
  // prevents a single crossing from pulling the path onto another line.
  const offsets=hits.map((_,i)=>{
    const neighbors=hits.slice(Math.max(0,i-2),i+3).filter(p=>p&&p.sign*vote>0)
    if(neighbors.length<Math.min(3,i+2,count+1-i))return 0
    const values=neighbors.map(p=>p.shift).sort((a,b)=>a-b)
    const mid=values[Math.floor(values.length/2)]
    if(values.filter(v=>Math.abs(v-mid)<1).length<2)return 0
    return mid
  })
  // A well-centered stroke already covers the line. Leave it alone
  // unless a substantial stretch is off by more than a third of the radius.
  if(offsets.filter(v=>Math.abs(v)>radius/3).length<count*.2)return
  const path=[]
  function add(span,d,shift){
    const {x,y,dx,dy,start}=span
    path.push([(x+.5+dx*(d-start)-dy*shift)/w,(y+.5+dy*(d-start)+dx*shift)/h])
  }
  let index=0
  for(const span of spans){
    add(span,span.start,offsets[Math.floor(span.start*count/length)]||0)
    while(index<count&&(index+.5)*length/count<span.end){
      add(span,(index+.5)*length/count,offsets[index])
      index++
    }
  }
  add(spans.at(-1),length,offsets.at(-1))
  return patchPins(path,w,h,radius)
}
