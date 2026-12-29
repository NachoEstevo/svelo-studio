import {filterAlpha} from '../../lib/compose/selection-filter.js'
import {fillTexture} from '../../lib/compose/texture-fill.js'
import {heal} from '../../lib/compose/heal.js'
import {createPng16} from '../../lib/png16.js'
import {removeAlpha} from './remove-mask.js'
import {loadSources} from './deep-source.js'

const smaller='Select a smaller object. Try one area at a time.'
const border='Leave a little clean space between the selection and each edge.'

function region(source,mask,margin){
  const {width,height}=source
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
  // Texture checks three pixels past each hole. The outermost row and
  // column of Remove's feather are already clear, so two more suffice.
  // Keep the original clearance for Heal's different blur footprint.
  const clearance=margin===undefined?4:2
  if(Math.min(left,top,width-left-w,height-top-h)<clearance)throw Error(border)
  let mx=Math.max(48,Math.ceil(w*1.15)),my=Math.max(48,Math.ceil(h*1.15))
  while((w+2*mx)*(h+2*my)>3000000){
    mx=Math.floor(mx*.9)
    my=Math.floor(my*.9)
  }
  const x=Math.max(0,left-mx),y=Math.max(0,top-my)
  return {x,y,width:Math.min(width,left+w+mx)-x,height:Math.min(height,top+h+my)-y,
    left,top,w,h,pad,sx,sy,threshold}
}

function legacyAlpha(mask,box){
  const {x,y,width,height,left,top,w,h,sx,sy,pad,threshold}=box
  const matte=new Uint8ClampedArray(width*height*4)
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const row=Math.floor((j+y+.5)/sy),col=Math.floor((i+x+.5)/sx)
    if(mask.pixels[4*(row*mask.width+col)+3]>=threshold)matte[4*(j*width+i)+3]=255
  }
  filterAlpha(matte,width,height,pad-3,false)
  filterAlpha(matte,width,height,1,true)
  const alpha=new Uint8Array(w*h)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    alpha[j*w+i]=matte[4*((j+top-y)*width+i+left-x)+3]
  }
  return alpha
}

export function repair(source,mask,options){
  const margin=options?.margin
  if(margin!==undefined&&(!Number.isInteger(margin)||margin<0||margin>32)){
    throw Error('Choose a whole-pixel margin from 0 to 32.')
  }
  const box=region(source,mask,margin)
  if(options?.generate){
    // Center a square around the hole. Shift at the frame boundaries so
    // real pixels take precedence over padding on the shorter dimension.
    const size=Math.min(1732,Math.max(64,Math.round(Math.max(box.w,box.h)*2.15)))
    box.width=Math.min(size,source.width)
    box.height=Math.min(size,source.height)
    box.x=Math.max(0,Math.min(source.width-size,Math.round(box.left+(box.w-size)/2)))
    box.y=Math.max(0,Math.min(source.height-size,Math.round(box.top+(box.h-size)/2)))
  }
  const {x,y,width,height,left,top,w,h}=box
  const alpha=margin===undefined?legacyAlpha(mask,box):removeAlpha(mask,box,margin)
  // Exclude the entire feather from the donor search. A partly covered
  // pixel can still contain the object's color.
  const holes=new Uint8Array(width*height)
  let count=0
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    if(!alpha[j*w+i])continue
    holes[(j+top-y)*width+i+left-x]=1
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
  if(options?.generate){
    return import('./generate.js').then(async({generate})=>{
      await generate(pixels,holes,box,count)
      return overlay(box,pixels,holes,alpha,source.max)
    })
  }
  const result=heal(width,height,pixels,holes)
  if(options?.texture&&!result?.exact)fillTexture(width,height,pixels,holes,box,count)
  return overlay(box,pixels,holes,alpha,source.max)
}

function overlay(box,pixels,holes,alpha,max){
  const {x,y,width,left,top,w,h}=box
  // Only the repair travels to the project. Discard the donor surroundings
  // and clear hidden RGB on the transparent part of the bounding box.
  const output=new Uint16Array(4*w*h)
  const factor=65535/max
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const from=4*((j+top-y)*width+i+left-x),to=4*(j*w+i)
    if(!holes[from/4])continue
    for(let k=0;k<3;k++)output[to+k]=pixels[from+k]*factor
    output[to+3]=alpha[j*w+i]*257
  }
  return {pixels:output,x:left,y:top,width:w,height:h}
}

export async function makeRepair(asset,mask,options){
  const sources=await loadSources(new Set([mask,asset]))
  const source=sources.get(asset)
  const {x,y,width,height,pixels}=await repair(source,sources.get(mask),options)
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
