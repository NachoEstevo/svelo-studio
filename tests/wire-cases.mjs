// Build the same in-frame cables per image on both servers. The two crossing
// spans go through manually located foliage when available. A separate pair
// shares slope and sag. Widths and coordinates are in source pixels.
export function addCables(ctx,id,tree){
  const {width:w,height:h}=ctx.canvas
  let seed=(id^0x9e3779b9)>>>0
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const [cx,cy]=tree||[w*(.3+rand()*.4),h*(.3+rand()*.4)]
  const vertical=h>w
  const along=vertical?h:w,cross=vertical?w:h
  const level=vertical?cx:cy
  const side=level<cross*.5?1:-1
  const spans=[]
  function draw(kind,tall,x,y,slope,curve,thickness,bright=false){
    const length=tall?h:w,limit=tall?w:h
    const points=[]
    for(let i=0;i<=128;i++){
      const u=i/128,d=u-x/length
      const v=y+limit*d*(slope-curve*d)
      points.push(tall?[v,u*length]:[u*length,v])
    }
    ctx.strokeStyle=bright?'#d7dcdd':'#212024'
    ctx.lineWidth=thickness
    ctx.beginPath()
    for(const [a,b] of points)ctx.lineTo(a,b)
    ctx.stroke()
    spans.push({kind,points,thickness})
  }
  // Keep both crossings inside the image even near the corners.
  function crossing(tall,x,y,thickness){
    const room=Math.min(.25,y/(tall?w:h),1-y/(tall?w:h))
    const slope=(rand()>.5?1:-1)*room*(.26+.38*rand())
    draw('cross',tall,x,y,slope,room*rand()*.29,thickness)
  }
  crossing(false,cx,cy,.68+.4*rand())
  crossing(true,cy,cx,.85+.5*rand())
  const a=side>0?.76:.18,slope=(rand()-.5)*.34,sag=rand()*.15
  const spacing=3.25+3.5*rand()
  draw('pair',vertical,along/2,cross*a,slope,sag,.83+.32*rand())
  draw('pair',vertical,along/2,cross*a+spacing,slope,sag,1+.52*rand())
  const offset=side>0?.15:.85
  draw('thin',vertical,along/2,cross*offset,(rand()-.5)*.25,.12*rand(),.45+.3*rand(),rand()<.2)
  return spans
}

// One-to-one assignment. A single wide suggestion cannot claim a pair.
// The synthetic test uses less than half the closest pair spacing.
// Hand traces allow two pixels for annotation uncertainty.
export function scoreCables(ctx,spans,marks,tolerance=1.25){
  const {width:w,height:h}=ctx.canvas
  ctx.lineWidth=2*tolerance
  ctx.lineCap=ctx.lineJoin='round'
  const paths=marks.map(mark=>{
    const path=new Path2D()
    for(const [x,y] of mark.path)path.lineTo(x*w,y*h)
    return path
  })
  const edges=[]
  for(const [i,ref] of spans.entries())for(const [j,path] of paths.entries()){
    const hits=ref.points.reduce((n,[x,y])=>n+Number(ctx.isPointInStroke(path,x,y)),0)
    if(hits)edges.push({i,j,ratio:hits/ref.points.length})
  }
  const used=new Set(),coverage=spans.map(()=>0)
  for(const {i,j,ratio} of edges.sort((a,b)=>b.ratio-a.ratio)){
    if(coverage[i]||used.has(j))continue
    used.add(j)
    coverage[i]=ratio
  }
  return coverage
}
