// Keep the box in photo coordinates until after scaling to the mask grid.
// Extra context lets the model see the object's outline and its neighbors.
export function subjectWindow(box,width,height,square=false,{removal=false}={}) {
  const invalid=()=>Error('Draw a box around the object inside the photo.')
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw invalid()
  const [x,y,sw,sh]=box
  if(x<0||y<0||sw<=0||sh<=0||x+sw>1.000001||y+sh>1.000001)throw invalid()
  const cx=(x+sw/2)*width,cy=(y+sh/2)*height
  const bw=sw*width,bh=sh*height
  // For upright removal targets, keep lateral context for separating
  // neighbors but give the figure more rows on the square model grid.
  // Start near the torso, above bags or arms crossing the waist.
  const upright=removal&&!square&&bh>=24&&bh>=1.5*bw&&bh<=5*bw
  // An optional square crop preserves the subject's proportions on the
  // square model grid. Match the usual area unless a very long, thin box
  // needs more room to keep both ends inside after pixel rounding.
  const side=square?Math.max(24,Math.round(3.5*Math.sqrt(bw*bh)),Math.ceil(Math.max(bw,bh))+1):0
  const spanX=side||Math.max(24,Math.round(bw*3.5))
  const spanY=side||Math.max(24,Math.round(bh*(upright?2:3.5)))
  const left=Math.max(0,Math.round(cx-spanX/2)),top=Math.max(0,Math.round(cy-spanY/2))
  const w=Math.min(width,Math.round(cx+spanX/2))-left
  const h=Math.min(height,Math.round(cy+spanY/2))-top
  const point={x:(cx-left)/w,y:(cy-top)/h}
  if(upright){
    point.retryY=point.y
    point.y=(cy-.15*bh-top)/h
  }
  return {left,top,w,h,point,bounds:[x*width-left,y*height-top,bw,bh]}
}

// A square in image pixels, a small crop or the frame edges can make both
// prompts identical. Compare both the crop and the click on the mask grid.
export function hasAlternateWindow(box,width,height) {
  const a=subjectWindow(box,width,height,false,{removal:true}),b=subjectWindow(box,width,height,true)
  return a.left!==b.left||a.top!==b.top||a.w!==b.w||a.h!==b.h||
    Math.floor(a.point.y*512)!==Math.floor(b.point.y*512)
}

// Reject unrelated instances beyond the box. Feather just outside the
// drawn boundary so a loosely drawn box does not cut a hard rectangle.
function falloff(value,start,span) {
  return Math.min(1,Math.max(0,1+Math.min(value-start,start+span-value)/(.1*span)))
}

export function limitSubject(mask,w,h,[x,y,sw,sh]) {
  const coverage=new Float32Array(w)
  for(let i=0;i<w;i++)coverage[i]=falloff(i+.5,x,sw)
  for(let j=0;j<h;j++){
    const vertical=falloff(j+.5,y,sh)
    for(let i=0;i<w;i++){
      const n=(j*w+i)*4
      mask[n]=mask[n+1]=mask[n+2]=Math.round(mask[n]*coverage[i]*vertical)
    }
  }
}

// The center can land between limbs or on a small occluding object. Try a
// different point only for sparse masks. Reject a second prediction if it
// grabs a much larger neighbor extending beyond the user's box.
export function boxedSubject({bounds,w,h,edge,point},predict) {
  const [x,y,width,height]=bounds
  const startX=x*edge/w,endX=(x+width)*edge/w
  const startY=y*edge/h,endY=(y+height)*edge/h
  const area=(endX-startX)*(endY-startY)
  const first=predict(point)
  if(area<16)return first
  function coverage(map){
    let inside=0,outside=0
    if(map)for(let k=0;k<map.length;k++){
      if(map[k]<.5)continue
      const u=k%edge+.5,v=Math.floor(k/edge)+.5
      if(u>=startX&&u<=endX&&v>=startY&&v<=endY)inside++
      else outside++
    }
    return {inside,outside}
  }
  const original=coverage(first)
  if(original.inside>=.18*area)return first
  // Inference overwrites the same WASM tensor, including on a weak click.
  const previous=first?.slice()
  let next
  const retryY=point.retryY??point.y-.2*height/h
  try{next=predict({x:point.x,y:retryY})}
  catch{return previous}
  const {inside,outside}=coverage(next)
  if(inside<Math.max(.06*area,1.5*original.inside)||outside>.1*inside)return previous
  return next
}
