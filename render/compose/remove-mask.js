// Work only inside the native patch. Project each selected mask cell onto
// all pixels it covers, including thin strokes on a higher-resolution mask.
function seeds(mask,{left,top,w,h,sx,sy,threshold},limit){
  const distance=new Uint8Array(w*h).fill(limit)
  const {x:ox=0,y:oy=0,width:cols=mask.width,height:rows=mask.height}=mask.crop||{}
  const x0=Math.max(ox,Math.floor(left/sx)),x1=Math.min(ox+cols,Math.ceil((left+w)/sx))
  const y0=Math.max(oy,Math.floor(top/sy)),y1=Math.min(oy+rows,Math.ceil((top+h)/sy))
  for(let y=y0;y<y1;y++){
    // A protected cell can straddle the patch boundary.
    const start=Math.max(0,Math.floor(y*sy+1e-7)-top)
    const end=Math.min(h,Math.ceil((y+1)*sy-1e-7)-top)
    const base=4*((y-oy)*cols-ox)+3
    for(let x=x0;x<x1;){
      if(mask.pixels[base+4*x]<threshold){x++;continue}
      const a=Math.max(0,Math.floor(x*sx+1e-7)-left)
      do{x++}while(x<x1&&mask.pixels[base+4*x]>=threshold)
      const b=Math.min(w,Math.ceil(x*sx-1e-7)-left)
      for(let j=start;j<end;j++)distance.fill(0,j*w+a,j*w+b)
    }
  }
  return distance
}

// Exact circular dilation in two linear passes. First measure horizontal
// distance to the nearest seed, saturating outside the feather's support.
export function removeAlpha(mask,box,margin,protection=null){
  const {w,h}=box,limit=margin+2
  const distance=seeds(mask,box,limit)
  let allowed
  if(protection){
    const {width,height,pixels,max}=protection
    if(width!==mask.width||height!==mask.height||pixels?.length!==width*height*4||
      (max!==255&&max!==65535))throw Error('Protection must match the selection size.')
    // A partially erased cell can still exceed the selection threshold.
    // Exclude protected seeds first, then clip the margin and feather too.
    allowed=seeds(protection,{...box,threshold:max*.125},1)
    for(let i=0;i<distance.length;i++)if(!allowed[i])distance[i]=limit
  }
  for(let row=0;row<distance.length;row+=w){
    for(let i=row+1;i<row+w;i++)distance[i]=Math.min(distance[i],distance[i-1]+1)
    for(let i=row+w-2;i>=row;i--)distance[i]=Math.min(distance[i],distance[i+1]+1)
  }

  // Each candidate row contributes dx² + (y-row)² to its column. Keep
  // only rows that win somewhere, with the first coordinate of each win.
  const rows=new Int32Array(h),starts=new Float64Array(h)
  const alpha=new Uint8Array(w*h)
  for(let x=0;x<w;x++){
    let last=-1
    for(let y=0;y<h;y++){
      const dx=distance[y*w+x]
      if(dx===limit)continue
      let start
      while(last>=0){
        const r=rows[last],other=distance[r*w+x]
        start=(dx*dx+y*y-other*other-r*r)/(2*(y-r))
        if(start>starts[last])break
        last--
      }
      rows[++last]=y
      starts[last]=last?start:-Infinity
    }
    if(last<0)continue
    let k=0
    for(let y=0;y<h;y++){
      while(k<last&&starts[k+1]<=y)k++
      const r=rows[k],dx=distance[r*w+x],d2=dx*dx+(y-r)**2
      if(d2>=limit*limit)continue
      // Only feather outward. Every selected pixel and the entire margin
      // are replaced fully, even at a one-pixel tip or an inside corner.
      const t=Math.min(1,(limit-Math.sqrt(d2))/2)
      alpha[y*w+x]=Math.round(255*t*t*(3-2*t))
    }
  }
  if(allowed)for(let i=0;i<alpha.length;i++)if(!allowed[i])alpha[i]=0
  return alpha
}
