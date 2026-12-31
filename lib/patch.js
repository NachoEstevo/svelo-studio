// A spot has no path. A patch stores a centerline in normalized sensor space.
// Keep history compact and cap the GPU's work even for imported projects.
export const maxPatchPoints = 128
export const patchModes = ['auto','heal','clone']

export function validPatch(h) {
  if(!h || typeof h!=='object') return false
  if (h.path===undefined && h.mode===undefined) return h.wireDetail===undefined && h.wireSignal===undefined
  if (h.wireDetail!==undefined && typeof h.wireDetail!=='boolean') return false
  if (h.wireSignal!==undefined) {
    const signal=h.wireSignal
    if(!h.wireDetail || h.mode!=='auto' || !(h.path?.length>1) || !Array.isArray(signal))return false
    const [weight,offset,slope,diameter]=signal
    if(!Number.isFinite(weight)||weight<0||weight>1||!Number.isFinite(offset)||!Number.isFinite(slope))return false
    if(signal.length===4){
      // Measured profile: confidence, cable level, opacity and width in pixels.
      if(offset<0||offset>1||slope<.35||slope>1||!Number.isFinite(diameter)||diameter<.5||diameter>2.05)return false
    }else if(signal.length!==3||Math.abs(offset)>.32||slope<0||slope>.22)return false
  }
  return patchModes.includes(h.mode) && Number.isFinite(h.radius) && h.radius>0 && h.radius<=100 && Array.isArray(h.path) &&
    h.path.length>=1 && h.path.length<=maxPatchPoints && h.path.every(point=>
      Array.isArray(point) && point.length===2 && point.every(v=>Number.isFinite(v) && v>=0 && v<=1))
}

const clamp = v => Math.min(1,Math.max(0,v))
const rounded = v => Math.round(clamp(v)*1e7)/1e7

// Split the least accurate span first. A long straight wire costs a single
// segment, while tight turns keep their vertices up to the same hard limit.
export function simplifyPath(points,width,height,radius) {
  if (points.length<=2) return points
  const tolerance = Math.max(.1,radius*.08)**2
  const spans=[]
  function add(start,end) {
    const [x,y]=points[start], [u,v]=points[end]
    const dx=(u-x)*width, dy=(v-y)*height, norm=dx*dx+dy*dy
    let worst=tolerance,index
    for(let i=start+1;i<end;i++) {
      const a=(points[i][0]-x)*width, b=(points[i][1]-y)*height
      const t=norm?clamp((a*dx+b*dy)/norm):0
      const error=(a-t*dx)**2 + (b-t*dy)**2
      if(error>worst) { worst=error; index=i }
    }
    if(index!==undefined) spans.push({start,end,index,worst})
  }
  const keep=[0,points.length-1]
  add(...keep)
  while(spans.length && keep.length<maxPatchPoints) {
    let i=0
    for(let n=1;n<spans.length;n++) if(spans[n].worst>spans[i].worst) i=n
    const {start,end,index}=spans.splice(i,1)[0]
    keep.push(index)
    add(start,index)
    add(index,end)
  }
  return keep.sort((a,b)=>a-b).map(i=>points[i])
}

export function patchBounds(path) {
  let left=1,top=1,right=0,bottom=0
  for(const [x,y] of path) {
    left=Math.min(left,x)
    top=Math.min(top,y)
    right=Math.max(right,x)
    bottom=Math.max(bottom,y)
  }
  return [left,top,right,bottom]
}

// The handle follows the arc midpoint, even on a U-shaped stroke. Place
// the initial manual source along the normal with more room in the frame.
export function patchPins(points,width,height,radius) {
  const path=simplifyPath(points,width,height,radius).map(p=>p.map(rounded))
  const lengths=path.slice(1).map(([x,y],i)=>Math.hypot((x-path[i][0])*width,(y-path[i][1])*height))
  let half=lengths.reduce((a,b)=>a+b,0)/2
  let [x,y]=path[0],nx=1,ny=0
  for(const [i,len] of lengths.entries()) {
    if(half>len || !len) {half-=len;continue}
    const dx=(path[i+1][0]-path[i][0])/len, dy=(path[i+1][1]-path[i][1])/len
    x=path[i][0]+dx*half
    y=path[i][1]+dy*half
    nx=-dy*height
    ny=dx*width
    break
  }
  const [left,top,right,bottom]=patchBounds(path)
  const dx=nx*radius*2.6/width,dy=ny*radius*2.6/height
  const room=sign=>Math.min((left+sign*dx)*width,(1-right-sign*dx)*width)*Math.abs(nx)+
    Math.min((top+sign*dy)*height,(1-bottom-sign*dy)*height)*Math.abs(ny)
  const sign=room(1)>room(-1)?1:-1
  return {path,x:rounded(x),y:rounded(y),sx:rounded(x+sign*dx),sy:rounded(y+sign*dy)}
}

export function movePatch(spot,x,y) {
  const [left,top,right,bottom]=patchBounds(spot.path)
  const dx=Math.max(-left,Math.min(1-right,x-spot.x))
  const dy=Math.max(-top,Math.min(1-bottom,y-spot.y))
  const source=spot.mode==='auto'?{sx:rounded(spot.sx+dx),sy:rounded(spot.sy+dy)}:{}
  return {...source,x:rounded(spot.x+dx),y:rounded(spot.y+dy),
    path:spot.path.map(([u,v])=>[rounded(u+dx),rounded(v+dy)])}
}

// Clip the path to the current tile before padding. A long diagonal stroke
// should never make the renderer upload its entire bounding rectangle.
export function patchWindow(spot,box,w,h,radius) {
  const rx=radius/w,ry=radius/h
  let left=1,top=1,right=0,bottom=0
  let [x,y]=spot.path[0]
  for(const [u,v] of spot.path) {
    const dx=u-x,dy=v-y
    let t0=0,t1=1
    function clip(start,delta,lo,hi) {
      if(!delta) return start>=lo && start<=hi
      const a=(lo-start)/delta,b=(hi-start)/delta
      t0=Math.max(t0,Math.min(a,b))
      t1=Math.min(t1,Math.max(a,b))
      return t0<=t1
    }
    if(clip(x,dx,box.left-rx,box.right+rx) && clip(y,dy,box.top-ry,box.bottom+ry)) {
      left=Math.min(left,x+t0*dx,x+t1*dx)
      right=Math.max(right,x+t0*dx,x+t1*dx)
      top=Math.min(top,y+t0*dy,y+t1*dy)
      bottom=Math.max(bottom,y+t0*dy,y+t1*dy)
    }
    x=u
    y=v
  }
  if(left>right || top>bottom) return null
  const auto=spot.mode==='auto'
  // The largest automatic tap is 1.5 radii along the tangent for every
  // radius across the stroke. The extra two pixels cover subpixel strokes.
  const pad=auto?4.5*radius+2:spot.mode==='heal'?2.25*radius+1:radius
  const dx=auto?0:spot.sx-spot.x,dy=auto?0:spot.sy-spot.y
  return {left:left-pad/w+Math.min(0,dx),top:top-pad/h+Math.min(0,dy),
    right:right+pad/w+Math.max(0,dx),bottom:bottom+pad/h+Math.max(0,dy)}
}
