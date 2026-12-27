import {subjectWindow} from './subject-box.js'

function pixels(source,width,height) {
  const out=document.createElement('canvas')
  out.width=width
  out.height=height
  const paint=out.getContext('2d')
  paint.imageSmoothingQuality='high'
  paint.drawImage(source,0,0,width,height)
  const image=paint.getImageData(0,0,width,height)
  out.width=out.height=0
  return image.data
}

// Keep the source outside the worker. A long-lived editor should not retain
// either neural-network weights or the inference buffer after a selection.
export async function autoMask(source,kind,point,signal) {
  if(signal?.aborted) throw Error('Selection cancelled.')
  if(!source.width||!source.height) throw Error('Choose a photo to mask.')
  const scale=Math.min(1,1536/Math.max(source.width,source.height))
  const width=Math.max(1,Math.round(source.width*scale))
  const height=Math.max(1,Math.round(source.height*scale))
  const region=kind==='subject'&&point?.box?subjectWindow(point.box,width,height):null
  const {left,top,w,h,bounds}=region||{left:0,top:0,w:width,h:height}
  const canvas=document.createElement('canvas')
  if(region){
    canvas.width=w
    canvas.height=h
    const paint=canvas.getContext('2d')
    paint.imageSmoothingQuality='high'
    paint.drawImage(source,-left,-top,width,height)
    source=canvas
    point=region.point
  }
  const edge=kind==='subject'||kind==='fastSky'?512:256
  const detail=pixels(source,w,h),low=pixels(source,edge,edge)
  const scene=['sky','water','vegetation'].includes(kind)?pixels(source,512,512):null
  if(region)canvas.width=canvas.height=0
  const buffers=[detail.buffer,low.buffer]
  if(scene)buffers.push(scene.buffer)
  const worker=new Worker(new URL('./subject-worker.js',import.meta.url))
  let timer,cancel
  try {
    const result=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Selection timed out. Try a smaller photo.')),45000)
      cancel=()=>reject(Error('Selection cancelled.'))
      signal?.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.mask)
      worker.onerror=()=>reject(Error('The local mask worker could not start.'))
      worker.postMessage({kind,point,w,h,detail,low,edge,scene,bounds},buffers)
    })
    canvas.width=width
    canvas.height=height
    const paint=canvas.getContext('2d')
    if(region)paint.fillRect(0,0,width,height)
    paint.putImageData(new ImageData(result,w,h),left,top)
    const url=canvas.toDataURL('image/png')
    canvas.width=canvas.height=0
    if(!url.startsWith('data:image/png')) throw Error('Could not save this selection.')
    return url
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
    worker.terminate()
  }
}
