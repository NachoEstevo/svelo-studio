import {originalAsset} from './original.js'
import {sceneLabels} from '../landscape.js'
import {autoMaskCanvas} from '../subject.js'
import {selectionPixels} from '../selection-source.js'
import {assetSize} from './archive-image.js'
import {filterAlpha} from './selection-filter.js'

const clamp=v=>Math.max(0,Math.min(1,v))
const kinds=new Set(['subject','face','people','hair','skin','body','clothes','accessories','fastSky',...Object.keys(sceneLabels)])

function checkPoint(point) {
  if(!point||![point.x,point.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Click inside the selected layer.')
}

function detailScale(width,height){
  return Math.min(1,3072/Math.max(width,height),Math.sqrt(8e6/(width*height)))
}

// Ask the decoder for a bounded bitmap. Encoded dimensions may precede
// EXIF rotation, so take the axis order from the upright preview.
async function detailGuide(asset,preview,signal) {
  asset=await originalAsset(asset,signal)
  let {width,height}=await assetSize(asset)
  signal?.throwIfAborted()
  if((width-height)*(preview.width-preview.height)<0)[width,height]=[height,width]
  const scale=detailScale(width,height)
  const resizeWidth=Math.max(1,Math.floor(width*scale)),resizeHeight=Math.max(1,Math.floor(height*scale))
  if(preview.width===resizeWidth&&preview.height===resizeHeight)return preview
  try{
    const image=await createImageBitmap(asset,{imageOrientation:'from-image',resizeWidth,resizeHeight,resizeQuality:'high'})
    if(image.width===resizeWidth&&image.height===resizeHeight)return image
    image.close()
  }catch{}
  throw Error('Could not decode the original. Turn off High detail and try again.')
}

export async function selectObject(source,kind,point,signal,onUncertain,asset) {
  signal?.throwIfAborted()
  if(!kinds.has(kind))throw Error('Choose a selection tool.')
  if(kind==='subject'&&!point?.box||kind==='face'&&point)checkPoint(point)
  const guide=asset?await detailGuide(asset,source,signal):null
  try{
    signal?.throwIfAborted()
    return await autoMaskCanvas(source,kind,point,signal,null,true,onUncertain,guide)
  }finally{if(guide&&guide!==source)guide.close()}
}

export function createMask(width,height,full=false,keepDetail=false) {
  if(![width,height].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid mask size.')
  const scale=keepDetail?detailScale(width,height):Math.min(1,2048/Math.max(width,height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(width*scale))
  canvas.height=Math.max(1,Math.round(height*scale))
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('There isn’t enough memory for this mask.')
  if(full){
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
  }
  return canvas
}

export async function wand(source,point,tolerance=15,signal,contiguous=true) {
  signal?.throwIfAborted()
  checkPoint(point)
  const mask=createMask(source.width,source.height)
  const {width,height}=mask
  const rgba=selectionPixels(source,width,height)
  const worker=new Worker(new URL('./selection-worker.js',import.meta.url),{type:'module'})
  let cancel,timer
  try{
    const result=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Color selection timed out.')),15000)
      cancel=()=>reject(signal.reason)
      signal?.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.rgba)
      worker.onerror=()=>reject(Error('Could not start the color selection worker.'))
      worker.postMessage({rgba,width,height,point,tolerance,contiguous},[rgba.buffer])
    })
    mask.getContext('2d').putImageData(new ImageData(result,width,height),0,0)
    return mask
  }finally{
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
    worker.terminate()
  }
}

// Only the editable copy passed to brush can be changed in place.
// All other selection operations return a fresh mask.
export function combineMask(mask,selection,mode='replace',highDetail=false) {
  const op={add:'source-over',subtract:'destination-out',intersect:'destination-in',replace:'copy'}[mode]
  if(!op)throw Error('Invalid mask operation.')
  const edge=Math.max(selection.width,selection.height)
  const upgrade=highDetail&&mask&&edge>Math.max(mask.width,mask.height)
  const base=mode==='replace'||!mask||upgrade?selection:mask
  const result=createMask(base.width,base.height,!mask&&mode==='subtract',true)
  const {width,height}=result,ctx=result.getContext('2d')
  if(mask&&mode!=='replace')ctx.drawImage(mask,0,0,width,height)
  ctx.globalCompositeOperation=!mask&&mode==='intersect'?'copy':op
  ctx.drawImage(selection,0,0,width,height)
  ctx.globalCompositeOperation='source-over'
  return result
}

export function invertMask(mask) {
  return combineMask(null,mask,'subtract')
}

// The overlay can be refreshed every animation frame during a stroke.
// Reuse its display canvas without ever recoloring the mask itself.
export function tintMask(mask,color='#89dfd4',display) {
  const reuse=display&&display!==mask&&display.width===mask.width&&display.height===mask.height
  const result=reuse?display:createMask(mask.width,mask.height,false,true)
  const ctx=result.getContext('2d')
  ctx.globalCompositeOperation='copy'
  ctx.drawImage(mask,0,0,result.width,result.height)
  ctx.globalCompositeOperation='source-in'
  ctx.fillStyle=color
  ctx.fillRect(0,0,result.width,result.height)
  ctx.globalCompositeOperation='source-over'
  return result
}

function filter(mask,px,feather) {
  const result=combineMask(null,mask)
  if(!px)return result
  const {width,height}=result,ctx=result.getContext('2d')
  const image=ctx.getImageData(0,0,width,height)
  filterAlpha(image.data,width,height,px,feather)
  ctx.putImageData(image,0,0)
  return result
}

export const shiftMask=(mask,px)=>filter(mask,px,false)
export const featherMask=(mask,px)=>filter(mask,Math.max(0,px),true)

// Use the exact distance to a capsule, avoiding repeated soft stamps that
// accumulate to full opacity within one segment. Read only the dirty region.
export function brush(mask,from,to,{radius=20,hardness=.8,opacity=1,erase=false}={}) {
  const start=from||to,end=to||from
  const {width:w,height:h}=mask
  const x=start.x*w,y=start.y*h,dx=end.x*w-x,dy=end.y*h-y
  const r=Math.max(.5,radius),falloff=Math.max(1,r*(1-clamp(hardness)))
  const left=Math.max(0,Math.floor(x+Math.min(dx,0)-r-1))
  const top=Math.max(0,Math.floor(y+Math.min(dy,0)-r-1))
  const width=Math.min(w,Math.ceil(x+Math.max(dx,0)+r+1))-left
  const height=Math.min(h,Math.ceil(y+Math.max(dy,0)+r+1))-top
  if(width<=0||height<=0||opacity<=0)return mask
  const ctx=mask.getContext('2d')
  const image=ctx.getImageData(left,top,width,height),rgba=image.data
  const invLength2=1/(dx*dx+dy*dy||1),target=erase?0:255
  const gain=clamp(opacity)
  for(let j=0;j<height;j++){
    const v=top+j+.5-y
    for(let i=0;i<width;i++){
      const u=left+i+.5-x
      const t=clamp((u*dx+v*dy)*invLength2)
      const d=Math.sqrt((u-t*dx)**2+(v-t*dy)**2)
      if(d>=r+.5)continue
      const edge=clamp((r+.5-d)/falloff)
      const amount=gain*edge*edge*(3-2*edge)
      const p=(j*width+i)*4
      rgba[p]=rgba[p+1]=rgba[p+2]=255
      rgba[p+3]+=(target-rgba[p+3])*amount
    }
  }
  ctx.putImageData(image,left,top)
  return mask
}

export function maskBlob(mask) {
  return new Promise((resolve,reject)=>mask.toBlob(
    blob=>blob?resolve(blob):reject(Error('Could not save the layer mask.')),'image/png'))
}

export function gradient(mask,type,a,b){
  const {width:w,height:h}=mask,ctx=mask.getContext('2d')
  const x=a.x*w,y=a.y*h,u=b.x*w,v=b.y*h
  const length=Math.hypot(u-x,v-y)
  if(length<.01)return mask
  const ramp=type==='linear'?ctx.createLinearGradient(x,y,u,v):ctx.createRadialGradient(x,y,0,x,y,length)
  ramp.addColorStop(0,'#fff')
  ramp.addColorStop(1,'#fff0')
  ctx.globalCompositeOperation='copy'
  ctx.fillStyle=ramp
  ctx.fillRect(0,0,w,h)
  ctx.globalCompositeOperation='source-over'
  return mask
}

// Keep points in layer space. Canvas clipping lets a gesture continue past
// an edge and re-enter without bending a lasso along the image boundary.
export function shapeMask(width,height,type,points) {
  const result=createMask(width,height)
  if(points.length<(type==='lasso'?3:2))return result
  const {width:w,height:h}=result,ctx=result.getContext('2d')
  const a=points[0],b=points.at(-1)
  if(type==='linear'||type==='radial')return gradient(result,type,a,b)
  ctx.fillStyle='#fff'
  if(type==='lasso'){
    ctx.beginPath()
    ctx.moveTo(a.x*w,a.y*h)
    for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x*w,points[i].y*h)
    ctx.closePath()
    ctx.fill('evenodd')
  }else if(type==='rectangle'){
    ctx.fillRect(a.x*w,a.y*h,(b.x-a.x)*w,(b.y-a.y)*h)
  }else if(type==='ellipse'){
    ctx.beginPath()
    ctx.ellipse((a.x+b.x)*w/2,(a.y+b.y)*h/2,Math.abs(a.x-b.x)*w/2,Math.abs(a.y-b.y)*h/2,0,0,2*Math.PI)
    ctx.fill()
  }else throw Error('Choose a selection shape.')
  return result
}
