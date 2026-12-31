import {patchPins} from './patch.js'
import {wireSignal} from './wire-signal.js'
import {radiusScale} from './optics.js'

// Limit work and memory independently of the original resolution. Never
// transfer the source buffer (the editor still needs it for the export).
async function guide(image,w,h,width,height,signal){
  const pixels=image.raw16||image.data
  if(!pixels){
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=height
    try{
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(image,0,0,width,height)
      return ctx.getImageData(0,0,width,height).data
    }finally{canvas.width=canvas.height=0}
  }
  const data=new Uint8ClampedArray(width*height*4)
  const max=image.raw16?65535:255
  const gain=Math.max(1,image.scene?.headroom||1)
  // Average four samples per output pixel before encoding linear light.
  const xs=Int32Array.from({length:width*2},(_,x)=>4*Math.floor((x+.5)*w/(2*width)))
  for(let y=0;y<height;y++){
    const a=4*w*Math.floor((y+.25)*h/height),b=4*w*Math.floor((y+.75)*h/height)
    for(let x=0;x<width;x++){
      const l=xs[2*x],r=xs[2*x+1],p=4*(y*width+x)
      for(let k=0;k<4;k++){
        const value=(pixels[a+l+k]+pixels[a+r+k]+pixels[b+l+k]+pixels[b+r+k])/(4*max)
        data[p+k]=255*(image.scene&&k!==3?Math.sqrt(value*gain):value)
      }
    }
    if(y%192===191){
      await new Promise(resolve=>setTimeout(resolve,0))
      signal?.throwIfAborted()
    }
  }
  return data
}

// Compare several points against a previous repair, in native pixels. Two
// crossing lines can share a point without being the same repair.
function covered(path,mark,w,h){
  if(!mark.enabled||!mark.opacity||!mark.path||mark.path.length<2)return false
  const threshold=(mark.radius*radiusScale*Math.min(w,h))**2
  let matches=0
  for(const [x,y] of path){
    for(let i=1;i<mark.path.length;i++){
      const [a,b]=mark.path[i-1],[c,d]=mark.path[i]
      const u=(x-a)*w,v=(y-b)*h,dx=(c-a)*w,dy=(d-b)*h
      const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy||1)))
      if((u-dx*t)**2+(v-dy*t)**2<threshold){matches++;break}
    }
  }
  return matches>path.length*.55
}

export async function findWires(image,{signal,existing=[]}={}){
  signal?.throwIfAborted()
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const scale=Math.min(1,1920/Math.max(w,h))
  const width=Math.round(w*scale),height=Math.round(h*scale)
  if(Math.min(width,height)<32)return []
  const data=await guide(image,w,h,width,height,signal)
  signal?.throwIfAborted()
  const worker=new Worker(new URL('./wire-worker.js',import.meta.url),{type:'module'})
  let abort
  try{
    const lines=await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=()=>reject(Error('Wire detection unavailable. Trace a line instead.'))
      worker.postMessage({data,width,height},[data.buffer])
    })
    const fresh=lines.filter(({path})=>!existing.some(mark=>covered(path,mark,w,h)))
    return fresh.map(({path,radius,signal:profile})=>{
      const unit=radiusScale*Math.min(w,h)
      const r=Math.min(100*unit,radius/scale)
      const mark={...patchPins(path,w,h,r),mode:'auto',wireDetail:true,radius:r/unit,
        opacity:100,feather:22,match:90,enabled:true}
      // A subpixel footprint measured on a reduced or tone-encoded
      // guide does not describe the native sensor. Keep the native
      // signal sampler there and retain all measured vertices otherwise.
      const fit=profile&&scale===1&&!image.scene&&!image.p3?profile:wireSignal(mark,image)
      if(fit)mark.wireSignal=fit
      if(fit?.length===4)mark.path=path
      return mark
    })
  }finally{
    signal?.removeEventListener('abort',abort)
    worker.terminate()
  }
}
