import {people,pickFace} from './selection-model.js'
import {refineMask} from './subject-refine.js'

const edge=256

function fraction(map) {
  let count=0
  for(let i=0;i<map.length;i++)if(map[i]>=.5)count++
  return count/map.length
}

function sampleAt(map,{x,y}) {
  const index=v=>Math.min(edge-1,Math.max(0,Math.floor(v*edge)))
  return map[index(y)*edge+index(x)]
}

// Only a small, weak selection gets a second pass. Reuse the same model
// on a square of the higher resolution guide, keeping the click in frame.
function focus(runner,base,rgba,w,h,point) {
  if(typeof OffscreenCanvas!=='function')return
  const area=fraction(base),click=sampleAt(base,point)
  if(!area||area>=.01||click>=.90)return
  const width=Math.min(w,h)
  const size=Math.round(Math.max(width*.2,2*Math.sqrt(area*w*h)))
  if(size<32||size>width)return
  const left=Math.min(w-size,Math.max(0,Math.round(point.x*w-size/2)))
  const top=Math.min(h-size,Math.max(0,Math.round(point.y*h-size/2)))
  const pixels=new Uint8ClampedArray(size*size*4)
  for(let j=0;j<size;j++){
    const start=4*((top+j)*w+left)
    pixels.set(rgba.subarray(start,start+4*size),4*j*size)
  }
  const image=new OffscreenCanvas(size,size)
  image.getContext('2d').putImageData(new ImageData(pixels,size,size),0,0)
  const small=new OffscreenCanvas(edge,edge).getContext('2d')
  small.imageSmoothingQuality='high'
  small.drawImage(image,0,0,edge,edge)
  const low=small.getImageData(0,0,edge,edge).data
  const local={x:(point.x*w-left)/size,y:(point.y*h-top)/size}
  const map=people(runner,low,'face')
  if(sampleAt(map,local)<Math.max(.75,click))return
  const picked=pickFace(map,local)
  const ratio=fraction(picked)*size*size/(area*w*h)
  if(ratio<.5||ratio>4)return
  const mask=refineMask(low,picked,pixels,size,size,edge)
  for(let i=0;i<rgba.length;i+=4){
    rgba[i]=rgba[i+1]=rgba[i+2]=0
    rgba[i+3]=255
  }
  // Feather only where the crop ends inside the photo.
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.min(left?x:size,left+size<w?size-1-x:size,top?y:size,top+size<h?size-1-y:size)
    const t=Math.min(1,d/(size*.08))
    const n=4*((top+y)*w+left+x)
    rgba[n]=rgba[n+1]=rgba[n+2]=Math.round(mask[4*(y*size+x)]*t*t*(3-2*t))
  }
  return rgba
}

export function refineFace(runner,low,rgba,w,h,point,map=people(runner,low,'face')) {
  const picked=pickFace(map,point)
  // A failed optional crop must leave the original selection usable.
  try{
    const local=focus(runner,picked,rgba,w,h,point)
    if(local)return local
  }catch{}
  return refineMask(low,picked,rgba,w,h,edge)
}
