// Keep the box in photo coordinates until after scaling to the mask grid.
// Extra context lets the model see the object's outline and its neighbors.
export function subjectWindow(box,width,height) {
  const invalid=()=>Error('Draw a box around the object inside the photo.')
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw invalid()
  const [x,y,sw,sh]=box
  if(x<0||y<0||sw<=0||sh<=0||x+sw>1.000001||y+sh>1.000001)throw invalid()
  const cx=(x+sw/2)*width,cy=(y+sh/2)*height
  const spanX=Math.max(24,Math.round(sw*width*3.5))
  const spanY=Math.max(24,Math.round(sh*height*3.5))
  const left=Math.max(0,Math.round(cx-spanX/2)),top=Math.max(0,Math.round(cy-spanY/2))
  const w=Math.min(width,Math.round(cx+spanX/2))-left
  const h=Math.min(height,Math.round(cy+spanY/2))-top
  return {left,top,w,h,point:{x:(cx-left)/w,y:(cy-top)/h},
    bounds:[x*width-left,y*height-top,sw*width,sh*height]}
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
