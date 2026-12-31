import {guide,wireRegion} from './wire-guide.js'
import {wireSamples,wireSignal,wireSpans} from './wire-signal.js'
import {patchPins} from './patch.js'
import {radiusScale} from './optics.js'

// Only the explicit preset opts in to fitting both the arc and the width.
// A manual width or a freehand trace still uses the local centering pass.
export function fitWireStroke(mark,image,snap=false,presetEngine,existing){
  const source=snap&&presetEngine?wireRegion(image,mark):image
  const snapped=snap&&snapWire(mark,source,presetEngine,existing)
  const {paired,...fit}=snapped||{}
  if(snapped)Object.assign(mark,fit)
  // The single-wire transmission estimate is invalid for a close pair.
  const signal=paired?undefined:wireSignal(mark,source)
  if(signal)mark.wireSignal=signal
  else delete mark.wireSignal
}

// A cable is a narrow excursion with a similar background on BOTH sides.
// Reject step edges, multiple peaks and centers outside the original brush.
function center(row,radius) {
  if(row.some(p=>!p))return null
  const left=row[0].light,right=row.at(-1).light
  // Remove a gradual background slope before locating the peak.
  const delta=row.map((p,i)=>p.light-left-(right-left)*i/(row.length-1))
  const peak=delta.reduce((a,b)=>Math.abs(a)>Math.abs(b)?a:b)
  const contrast=Math.abs(peak)
  if(contrast<8||Math.abs(left-right)>contrast*.75)return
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

function supportedOffsets(hits,vote,radius){
  const count=hits.length
  if(Math.abs(vote)<count*.38)return
  // Keep supported peaks. A local median damps noise without flattening
  // changes in direction when the user's stroke crosses the cable.
  const offsets=hits.map((hit,i)=>{
    if(!hit||hit.sign*vote<=0)return
    const votes=[]
    for(let j=Math.max(0,i-2);j<=Math.min(count-1,i+2);j++){
      const neighbor=hits[j]
      if(neighbor?.sign===hit.sign&&Math.abs(neighbor.shift-hit.shift)<=1.25)votes.push(neighbor.shift)
    }
    if(votes.length<2)return
    votes.sort((a,b)=>a-b)
    const mid=Math.floor(votes.length/2)
    return .5*hit.shift+.25*(votes[mid]+votes[votes.length-1-mid])
  })
  // With fewer detections, require consistent evidence spread along the
  // trace. A single dense cluster can be an unrelated short edge.
  const first=offsets.findIndex(Number.isFinite),last=offsets.findLastIndex(Number.isFinite)
  const supported=offsets.filter(Number.isFinite)
  if(supported.length<count*.32)return
  if(Math.abs(vote)<count*.55&&(first>count*.25||count-1-last>count*.25))return
  // Count only measured offsets. Interpolation across crossings should
  // never be enough to move a well-centered trace.
  const displaced=supported.filter(v=>Math.abs(v)>radius/3)
  if(displaced.length<Math.max(count*.2,supported.length*.5))return
  // Bridge only short gaps between agreeing peaks. A null section is
  // outside the photo or partly transparent, so leave it untouched.
  let previous=first
  for(let i=first+1;i<=last;i++){
    if(offsets[i]===undefined)continue
    const gap=i-previous,delta=offsets[i]-offsets[previous]
    if(gap<=6&&Math.abs(delta)<radius&&!hits.slice(previous+1,i).includes(null)){
      for(let j=1;j<gap;j++)offsets[previous+j]=offsets[previous]+delta*j/gap
    }
    previous=i
  }
  for(let i=0;i<count;i++)offsets[i]??=0
  return offsets
}

// Sample at equal distances. Carry the original vertices forward so a
// rejected region or sharp corner never turns into a shortcut.
export function snapWire(mark,image,engine,existing) {
  if(!image||image.rawPreview||mark?.mode!=='auto'||!mark.path||mark.path.length<2)return
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const radius=mark.radius*radiusScale*Math.min(w,h)
  if(!(radius>=1&&radius<=8))return
  const {length,spans}=wireSpans(mark.path,w,h)
  if(length<Math.max(24,10*radius))return
  const count=Math.min(96,Math.max(9,Math.ceil(length/7)))
  if(engine?.wireGuide&&spans.length===1&&length>=70){
    const arc=guide(image,engine,spans[0],radius,w,h,existing)
    if(arc)return arc
  }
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
  const pixels=wireSamples(image,w,h,points,undefined,2*reach+1)
  if(!pixels.length)return
  const hits=Array(count).fill(null)
  let vote=0
  for(const {i,offset} of rows){
    const hit=center(pixels.slice(offset,offset+2*reach+1),radius)
    hits[i]=hit
    if(hit)vote+=hit.sign
  }
  const offsets=supportedOffsets(hits,vote,radius)
  if(!offsets)return
  const path=[]
  function add(span,d,shift){
    const {x,y,dx,dy,start}=span
    path.push([(x+.5+dx*(d-start)-dy*shift)/w,(y+.5+dy*(d-start)+dx*shift)/h])
  }
  function at(d){
    const f=Math.max(0,d*count/length-.5),i=Math.floor(f)
    return offsets[i]+(f-i)*((offsets[i+1]??offsets[i])-offsets[i])
  }
  let index=0
  for(const span of spans){
    add(span,span.start,at(span.start))
    while(index<count&&(index+.5)*length/count<span.end){
      add(span,(index+.5)*length/count,offsets[index])
      index++
    }
  }
  add(spans.at(-1),length,offsets.at(-1))
  return patchPins(path,w,h,radius)
}
