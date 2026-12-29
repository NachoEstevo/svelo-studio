// Count the full native footprint, including the margin and feather.
export const removalLimit=({width,height})=>Math.min(500000,.2*width*height)

export const smaller='Select a smaller object. Try one area at a time.'

export function removalBounds({width,height},mask,margin){
  let l=width,t=height,r=0,b=0
  const sx=width/mask.width,sy=height/mask.height,threshold=mask.max*.125
  for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
    if(mask.pixels[4*(y*mask.width+x)+3]<threshold)continue
    l=Math.min(l,x*sx)
    t=Math.min(t,y*sy)
    r=Math.max(r,(x+1)*sx)
    b=Math.max(b,(y+1)*sy)
  }
  if(l>=r||t>=b)throw Error('Select the object you want to remove first.')
  // Legacy Heal compensates for matte resolution and blurs three pixels.
  // Remove uses the requested native margin plus two pixels of feather.
  const pad=margin===undefined?Math.min(8,Math.ceil(Math.max(sx,sy)))+3:margin+2
  const left=Math.floor(l)-pad,top=Math.floor(t)-pad
  const w=Math.ceil(r)+pad-left,h=Math.ceil(b)+pad-top
  if(w>1200||h>1200)throw Error(smaller)
  return {left,top,w,h,pad,sx,sy,threshold}
}
