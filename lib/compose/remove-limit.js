// Count the full native footprint, including the margin and feather.
export const removalLimit=({width,height})=>Math.min(500000,.2*width*height)

export const smaller='Select a smaller object. Try one area at a time.'

const maxSide=1200
const removalPad=margin=>margin+2

// A wider prediction can extend 10% past each side. Check the native
// footprint before reading either canvas, even on downscaled previews.
export function removalBoxPlan({width,height},[x,y,w,h],margin){
  const dx=(margin+4)/width,dy=(margin+4)/height
  const left=x>=dx,right=1-x-w>=dx,top=y>=dy,bottom=1-y-h>=dy
  function fits(start,span,size){
    const low=Math.floor((start-.1*span)*size)
    const high=Math.ceil((start+1.1*span)*size)
    return high-low+2*removalPad(margin)<=maxSide
  }
  const retryContext=left&&right&&top&&bottom&&fits(x,w,width)&&fits(y,h,height)
  return {left,right,top,bottom,dx,dy,retryContext}
}

export function removalBounds({width,height},mask,margin){
  let l=width,t=height,r=0,b=0
  const sx=width/mask.width,sy=height/mask.height,threshold=mask.max*.125
  const {x:x0=0,y:y0=0,width:cols=mask.width,height:rows=mask.height}=mask.crop||{}
  // Most rows are blank. Reject eight alpha samples per iteration and
  // only project the two outer selected cells of each nonempty row.
  const {pixels}=mask
  for(let v=0;v<rows;v++){
    const start=4*v*cols+3,end=start+4*cols
    let first=start,last=end-4
    while(first+28<end&&(pixels[first]|pixels[first+4]|pixels[first+8]|pixels[first+12]|
      pixels[first+16]|pixels[first+20]|pixels[first+24]|pixels[first+28])<threshold)first+=32
    while(first<end&&pixels[first]<threshold)first+=4
    if(first===end)continue
    while(last>first&&pixels[last]<threshold)last-=4
    l=Math.min(l,(x0+(first-start)/4)*sx)
    t=Math.min(t,(y0+v)*sy)
    r=Math.max(r,(x0+(last-start)/4+1)*sx)
    b=(y0+v+1)*sy
  }
  if(l>=r||t>=b)throw Error('Select the object you want to remove first.')
  // Legacy Heal compensates for matte resolution and blurs three pixels.
  // Remove uses the requested native margin plus two pixels of feather.
  const pad=margin===undefined?Math.min(8,Math.ceil(Math.max(sx,sy)))+3:removalPad(margin)
  const left=Math.floor(l)-pad,top=Math.floor(t)-pad
  const w=Math.ceil(r)+pad-left,h=Math.ceil(b)+pad-top
  if(w>maxSide||h>maxSide)throw Error(smaller)
  return {left,top,w,h,pad,sx,sy,threshold}
}
