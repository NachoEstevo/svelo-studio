const edge=512
const clamp=value=>Math.min(1,Math.max(0,value))
const smooth=value=>{const t=clamp(value);return t*t*(3-2*t)}

// A portrait model can see clothing in rocks or skin in sand. Report a weak
// core or diffuse background evidence without rejecting a real small person.
export function uncertainPeople(map) {
  let active=0,strong=0,peak=0,outside=0
  for(let i=0;i<map.length;i++){
    const p=map[i]
    if(p<=.5){outside+=p;continue}
    active++
    if(p>=.95)strong++
    if(p>=.98)peak++
  }
  return strong<.15*active||peak<.25*active&&outside>.14*(map.length-active)
}

export function checkSelection(mask,{kind,scene},detected) {
  const pixels=mask.length/4
  let active=0
  for(let i=0;i<mask.length;i+=4)if(mask[i]>127)active++
  // Check the area detected before subtracting silhouettes. A narrow
  // opening still needs usable sky after the foreground is protected.
  if(kind==='sky'&&((detected??active)<pixels*.03||active<pixels*.015))
    throw Error('No clear sky found. Try skyline detection or paint a mask.')
  if(scene&&active<pixels*.015)throw Error('No clear '+kind+' found. Try a brush or a color range.')
  if(active<Math.max(4,pixels*.0002))throw Error('No clear selection found. Try Subject or a brush.')
}

function distance(rgb,a,b) {
  return Math.max(Math.abs(rgb[a]-rgb[b]),Math.abs(rgb[a+1]-rgb[b+1]),Math.abs(rgb[a+2]-rgb[b+2]))
}

// Favor areas reached from the top without crossing a silhouette. Two
// horizontal passes per row let the sky reach around a peak or antenna.
// Local contrast and chroma keep the flood out of textured foregrounds.
export function selectSky(rgb) {
  const cost=new Float32Array(edge*edge),local=new Float32Array(edge*edge)
  const mask=new Float32Array(cost.length)
  let area=0,average=0
  for(let n=0;n<edge*16;n++) average+=(rgb[4*n]+2*rgb[4*n+1]+rgb[4*n+2])/(4*16*edge)
  const floor=Math.max(85,average*.91)
  for(let y=0;y<edge;y++) {
    const row=y*edge
    for(let x=0;x<edge;x++){
      const n=row+x,i=n*4
      const r=rgb[i],g=rgb[i+1],b=rgb[i+2]
      const l=(r+2*g+b)/4
      const cyan=Math.max(0,Math.min(g-r,g-b)-11,g-r-52-2*Math.max(0,b-g))
      const warm=Math.max(0,r-b-121,g-b-80)
      const dark=Math.max(0,floor-l)
      const texture=x>1&&x<edge-2&&y>1&&y<edge-2?
        (distance(rgb,i,i-8)+distance(rgb,i,i+8)+distance(rgb,i,i-4096)+distance(rgb,i,i+4096))*.25:0
      local[n]=Math.max(texture/37,cyan/25,warm/36,dark/58,y>=5?distance(rgb,i,i-edge*20)/58:0)
      const previous=y?Math.max(cost[n-edge]+.0006+Math.max(0,texture-3)*.002,distance(rgb,i,i-edge*4)/36):
        Math.max((110-l)/38,(r-b-59)/30)
      cost[n]=Math.max(previous,local[n])
    }
    for(const step of [1,-1]) {
      for(let x=step>0?1:edge-2;x>=0&&x<edge;x+=step) {
        const n=row+x
        const via=Math.max(cost[n-step]+.001,distance(rgb,n*4,(n-step)*4)/36,local[n])
        cost[n]=Math.min(cost[n],via)
      }
    }
    for(let x=0;x<edge;x++) {
      const n=row+x
      mask[n]=smooth((1-cost[n])/.42)
      area+=mask[n]
    }
  }
  if(area<.012*cost.length||area>.92*cost.length) throw Error('No clear sky found. Try a brush or linear gradient.')
  horizon(mask,rgb)
  return mask
}

function response(terms,i,r,g,b) {
  return terms[i]*r+terms[i+1]*g+terms[i+2]*b+terms[i+3]
}

// Bound the final byte on the 256 px grid. Both the bilateral weights and
// the interpolated RGB fit are convex combinations within the same 3 × 3.
// A zero entry requests full evaluation. Otherwise store the level plus 1.
function definiteCells(mask,edge,terms) {
  const cells=new Uint16Array(mask.length)
  const peak=new Float64Array(mask.length)
  for(let i=0;i<peak.length;i++) {
    const p=i*4
    // Maximum linear fit over all possible guide colors.
    peak[i]=terms[p+3]+255*(Math.max(0,terms[p])+Math.max(0,terms[p+1])+Math.max(0,terms[p+2]))
  }
  for(let y=0;y<edge;y++)for(let x=0;x<edge;x++){
    let min=1,max=0,fit=0
    for(let j=Math.max(0,y-1);j<=Math.min(edge-1,y+1);j++){
      for(let i=Math.max(0,x-1);i<=Math.min(edge-1,x+1);i++){
        const k=j*edge+i,value=mask[k]
        min=Math.min(min,value)
        max=Math.max(max,value)
        fit=Math.max(fit,peak[k])
      }
    }
    const cell=y*edge+x
    if(min>=.94)cells[cell]=256
    else if(max<=.06)cells[cell]=1
    else if(max<.14){
      // Low probabilities often round to the same faint background value.
      // For coverage t in [a,b], bound t + 4*t*(1-t)*(fit-t) on both sides.
      const a=smooth((min-.06)/.88)
      const b=smooth((max-.06)/.88)
      const floor=Math.round(255*(a-4*b*b))
      const ceiling=Math.round(255*b*(1+4*smooth((fit-.06)/.88)))
      if(floor===ceiling)cells[cell]=floor+1
    }
  }
  return cells
}

// Interpolate neighboring RGB fits to avoid square cells at strand edges.
// Trust them most near half coverage. A certain pixel keeps its original
// label, so textured clothes and unrelated background cannot open holes.
function portraitEdge(terms,rgba,p,u,v,edge,a) {
  const x=Math.max(0,Math.min(edge-1,u)),y=Math.max(0,Math.min(edge-1,v))
  const i=Math.min(edge-2,Math.floor(x)),j=Math.min(edge-2,Math.floor(y))
  const dx=x-i,dy=y-j,top=(j*edge+i)*4,bottom=top+edge*4
  const r=rgba[p],g=rgba[p+1],b=rgba[p+2]
  const t=(1-dx)*response(terms,top,r,g,b)+dx*response(terms,top+4,r,g,b)
  const s=(1-dx)*response(terms,bottom,r,g,b)+dx*response(terms,bottom+4,r,g,b)
  const fit=smooth(((1-dy)*t+dy*s-.06)/.88)
  return a+4*a*(1-a)*(fit-a)
}

// A joint bilateral upsample uses local color agreement to recover edges
// from the full-size guide. Restrict the search to a 3 × 3 neighborhood.
export function refineMask(low,mask,rgba,width,height,edge=512,terms,kind) {
  const portrait=kind==='people'&&terms&&edge>1
  const cells=portrait&&definiteCells(mask,edge,terms)
  for(let y=0;y<height;y++) {
    const v=(y+.5)*edge/height-.5
    const top=Math.max(0,Math.round(v)-1),bottom=Math.min(edge-1,Math.round(v)+1)
    for(let x=0;x<width;x++) {
      const u=(x+.5)*edge/width-.5,p=(y*width+x)*4
      if(cells){
        const fixed=cells[Math.round(v)*edge+Math.round(u)]
        if(fixed&&rgba[p+3]===255){
          rgba[p]=rgba[p+1]=rgba[p+2]=fixed-1
          continue
        }
      }
      const left=Math.max(0,Math.round(u)-1),right=Math.min(edge-1,Math.round(u)+1)
      let sum=0,total=0
      for(let j=top;j<=bottom;j++) for(let i=left;i<=right;i++) {
        const n=j*edge+i,k=n*4
        const dr=low[k]-rgba[p],dg=low[k+1]-rgba[p+1],db=low[k+2]-rgba[p+2]
        const range=1+(dr*dr+dg*dg+db*db)/1200
        const spatial=1+(u-i)**2+(v-j)**2
        const w=1/(range*spatial*spatial)
        sum+=mask[n]*w
        total+=w
      }
      let coverage=sum/total
      if(terms&&!portrait){
        const i=4*(Math.round(v)*edge+Math.round(u))
        const fitted=rgba[p]*terms[i]+rgba[p+1]*terms[i+1]+rgba[p+2]*terms[i+2]+terms[i+3]
        coverage+=.66*(clamp(fitted)-coverage)
      }
      let alpha=smooth((coverage-.06)/.88)
      if(portrait&&alpha>0&&alpha<1)alpha=portraitEdge(terms,rgba,p,u,v,edge,alpha)
      const level=Math.round(alpha*rgba[p+3])
      rgba[p]=rgba[p+1]=rgba[p+2]=level
      rgba[p+3]=255
    }
  }
  return rgba
}
// Choose a continuous downward luminance break across neighboring columns.
// This stops the flood at a hazy horizon when the water reflects the sky.
function horizon(mask,rgb) {
  const luma=new Float32Array(mask.length)
  for(let i=0;i<mask.length;i++) luma[i]=(rgb[4*i]+2*rgb[4*i+1]+rgb[4*i+2])*.25
  const prev=new Float32Array(edge),next=new Float32Array(edge)
  const links=new Uint16Array(mask.length)
  const step=1.7
  let bestY=0
  for(let x=0;x<edge;x++){
    // Two sweeps give the cheapest linear penalty for changing height.
    const offset=x*edge
    for(let y=0;y<edge;y++){
      if(y>0&&prev[y-1]-step>prev[y]) {
        prev[y]=prev[y-1]-step
        links[offset+y]=links[offset+y-1]
      } else links[offset+y]=y
    }
    for(let y=edge-2;y>=0;y--){
      if(prev[y+1]-step>prev[y]) {
        prev[y]=prev[y+1]-step
        links[offset+y]=links[offset+y+1]
      }
    }
    let score=0
    for(let y=0;y<edge;y++){
      const n=y*edge+x
      const drop=y>11&&y<edge-12 ? luma[n-12*edge]+luma[n-4*edge]-luma[n+4*edge]-luma[n+12*edge] : 0
      next[y]=prev[y]+score+Math.min(12,Math.max(0,drop*.09))
      score+=(mask[n]-.63)*.09
    }
    prev.set(next)
  }
  bestY=prev.indexOf(Math.max(...prev))
  for(let x=edge-1;x>=0;x--) {
    for(let y=bestY;y<edge;y++) mask[y*edge+x]*=smooth((bestY+5-y)/5)
    bestY=links[x*edge+bestY]
  }
}
