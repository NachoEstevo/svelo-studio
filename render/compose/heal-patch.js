import {filterAlpha} from '../../lib/compose/selection-filter.js'
import {heal} from '../../lib/compose/heal.js'
import {createPng16} from '../../lib/png16.js'
import {loadSources} from './deep-source.js'

const smaller='Select a smaller object. Try one area at a time.'
const border='Leave a little clean space between the selection and each edge.'

function region(source,mask){
  const {width,height}=source
  let l=width,t=height,r=0,b=0
  const sx=width/mask.width,sy=height/mask.height
  for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
    if(mask.pixels[4*(y*mask.width+x)+3]<mask.max*.125)continue
    l=Math.min(l,x*sx)
    t=Math.min(t,y*sy)
    r=Math.max(r,(x+1)*sx)
    b=Math.max(b,(y+1)*sy)
  }
  if(l>=r||t>=b)throw Error('Select the object you want to remove first.')
  // Compensate for the resolution of the matte. Three additional pixels
  // cover the full support of the feather filter.
  const pad=Math.min(8,Math.ceil(Math.max(sx,sy)))+3
  const left=Math.floor(l)-pad,top=Math.floor(t)-pad
  const w=Math.ceil(r)+pad-left,h=Math.ceil(b)+pad-top
  if(w>1200||h>1200)throw Error(smaller)
  if(Math.min(left,top,width-left-w,height-top-h)<4)throw Error(border)
  let mx=Math.max(48,Math.ceil(w*1.15)),my=Math.max(48,Math.ceil(h*1.15))
  while((w+2*mx)*(h+2*my)>3000000){
    mx=Math.floor(mx*.9)
    my=Math.floor(my*.9)
  }
  const x=Math.max(0,left-mx),y=Math.max(0,top-my)
  return {x,y,width:Math.min(width,left+w+mx)-x,height:Math.min(height,top+h+my)-y,
    left,top,w,h,pad,sx,sy}
}

export function repair(source,mask){
  const box=region(source,mask)
  const {x,y,width,height,left,top,w,h,sx,sy,pad}=box
  const matte=new Uint8ClampedArray(width*height*4)
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const row=Math.floor((j+y+.5)/sy),col=Math.floor((i+x+.5)/sx)
    if(mask.pixels[4*(row*mask.width+col)+3]>=mask.max*.125)matte[4*(j*width+i)+3]=255
  }
  filterAlpha(matte,width,height,pad-3,false)
  filterAlpha(matte,width,height,1,true)
  const holes=new Uint8Array(width*height)
  let count=0
  for(let i=0;i<holes.length;i++)if(matte[i*4+3]){
    holes[i]=1
    count++
  }
  if(!count)throw Error('This selection is too thin to repair.')
  if(count>Math.min(500000,.2*source.width*source.height))throw Error(smaller)
  const pixels=new source.pixels.constructor(4*width*height)
  for(let j=0;j<height;j++){
    const start=4*((j+y)*source.width+x)
    pixels.set(source.pixels.subarray(start,start+4*width),j*4*width)
  }
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==source.max){
    throw Error('Select an area surrounded by opaque photo pixels.')
  }
  heal(width,height,pixels,holes)
  // Only the repair travels to the project. Discard the donor surroundings
  // and clear hidden RGB on the transparent part of the bounding box.
  const output=new Uint16Array(4*w*h)
  const factor=65535/source.max
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const from=4*((j+top-y)*width+i+left-x),to=4*(j*w+i)
    if(!holes[from/4])continue
    for(let k=0;k<3;k++)output[to+k]=pixels[from+k]*factor
    output[to+3]=matte[from+3]*257
  }
  return {pixels:output,x:left,y:top,width:w,height:h}
}

export async function makeRepair(asset,mask){
  const sources=await loadSources(new Set([mask,asset]))
  const source=sources.get(asset)
  const {x,y,width,height,pixels}=repair(source,sources.get(mask))
  sources.clear()
  const png=createPng16(width,height,source.colorSpace)
  try{
    await png.write({x:0,y:0,w:width,h:height},pixels)
    return {asset:await png.finish(),x,y,width,height,frameWidth:source.width,frameHeight:source.height}
  }catch(error){
    png.abort()
    throw error
  }
}
