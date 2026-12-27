import {decodePhoto} from '../lib/library.js'
import {connectPreview} from '../lib/preview.js'
import {releaseRawFrame} from '../lib/raw.js'
import {defaults} from '../lib/settings.js'
import {createRenderer} from '../render/index.js'
import {addBitmapMask} from '../ui/brush.js'
import {addSample,pointPanel} from '../ui/points.js'
import {comparePatch,comparePeople} from './face-measure.js'
import {portraits} from './portrait-range.js'

export function rawProbe(index) {
  const {name,ev,...patches}=portraits[index]
  return {name,ev,patches,size:80,raw:true}
}

export function photoProbe(row) {
  if(row.raw!==undefined)return rawProbe(row.raw)
  const name=String(row.id).padStart(12,'0')+'.jpg'
  const patches={}
  for(const key of ['cheek','check','control','person']){
    if(row[key])patches[key]=row[key].map(c=>c-3)
  }
  return {name,patches,size:7,set:row.set,width:row.width,height:row.height}
}

function crop(bytes,width,x,y,size) {
  const pixels=new Uint8Array(size*size*4)
  for(let j=0;j<size;j++){
    const offset=((y+j)*width+x)*4
    pixels.set(bytes.subarray(offset,offset+size*4),j*size*4)
  }
  return pixels
}

function nativeRead(renderer,canvas,width,height) {
  // The browser returns rows from the bottom left. COCO and the RAW
  // landmarks use upright coordinates from the top left.
  const gl=canvas.getContext('webgl2')
  return (s,x=0,y=0,w=width,h=height)=>{
    const viewport={x:x/width,y:y/height,w:w/width,h:h/height}
    const region=renderer.draw(s,{viewport})
    if(!region&&(canvas.width!==width||canvas.height!==height))throw Error('Native zoom unavailable.')
    const data=new Uint8Array(w*h*4)
    const u=x-Math.round((region?.x||0)*width),v=y-Math.round((region?.y||0)*height)
    if(u<0||v<0||u+w>canvas.width||v+h>canvas.height)throw Error('Patch outside the frame.')
    gl.readPixels(u,canvas.height-v-h,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Could not read the native pixels.')
    const row=w*4
    for(let j=0;j<Math.floor(h/2);j++){
      const top=j*row,bottom=(h-1-j)*row
      const tmp=data.slice(bottom,bottom+row)
      data.copyWithin(bottom,top,top+row)
      data.set(tmp,top)
    }
    return data
  }
}

async function coverage(bitmap,width,height,patches,size) {
  const mask=new Image()
  mask.src=bitmap
  await mask.decode()
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const out={}
  for(const [key,[x,y]] of Object.entries(patches)){
    ctx.drawImage(mask,-x,-y,width,height)
    const bytes=ctx.getImageData(0,0,size,size).data
    let sum=0
    for(let i=0;i<bytes.length;i+=4)sum+=bytes[i]
    out[key]=sum/(255*size*size)
  }
  return out
}

// Only the panel is mounted. Use the same selection source, native
// picker and button handler as the editor, without opening the library.
export async function faceCheck() {
  const canvas=document.getElementById('preview'),panel=document.getElementById('panel')
  const renderer=await createRenderer(canvas)
  renderer.display.set('srgb')
  const ctx={
    mode:'point',sampleBase:renderer.sampleBase,
    addBitmapMask:(...args)=>addBitmapMask(ctx,...args),
    commit:label=>ctx.log.push(label),
    notify:error=>{ctx.notice=error},
    refresh(){
      panel.replaceChildren()
      pointPanel(panel,ctx)
    },
    draw(){},
  }
  const preview=connectPreview(ctx,renderer)
  ctx.maskSource=preview.maskSource
  async function measure(file,entry,labels){
    const {name,patches,size,ev=0}=entry
    const image=await decodePhoto(file,entry.raw?'scene':'srgb')
    try{
      const {naturalWidth:w,naturalHeight:h}=image
      if(entry.width&&(entry.width!==w||entry.height!==h))throw Error('Unexpected source dimensions.')
      if(!!image.scene!==!!entry.raw)throw Error('Choose the corresponding camera RAW or JPEG.')
      const result={name,width:w,height:h,ev,iso:image.rawInfo?.iso,log:[]}
      if(entry.set)result.set=entry.set
      const s=defaults()
      Object.assign(ctx,{s,photo:{id:name},pointIndex:0,skin:false,pointAnchor:null,
        sampling:null,showRange:false,notice:null,log:result.log})
      preview.setImage(image)
      if(image.scene)Object.assign(s,await preview.autoDetail(),{sharpen:0,exposure:ev})
      const read=nativeRead(renderer,canvas,w,h)
      const [x,y]=patches.cheek
      read(s,x,y,size,size)
      ctx.refresh()
      panel.querySelector('.tabs button:nth-child(2)').click()
      const center=Math.floor(size/2)+.5
      addSample(ctx,(x+center)/w,(y+center)/h)
      const point=s.points[0]
      if(!point)return {...result,stage:'sample',error:ctx.notice||'No color sample.'}
      if(!point.skin||point.mask!==-1)throw Error('Expected an unmasked Skin sample.')
      Object.assign(result,{rgb:point.rgb,space:point.space||'srgb'})
      // Keep the unmasked reference independent of addBitmapMask, which
      // mutates the live point and appends to the masks array.
      const frames={base:{...s,masks:[],points:[]},global:{...s,masks:[],points:[{...point}]}}
      if(image.scene){
        panel.querySelector('#recover-texture').click()
        if(!point.recoverTexture)throw Error('Texture recovery unavailable.')
        frames.globalTexture={...s,masks:[],points:[{...point}]}
        panel.querySelector('#recover-texture').click()
      }
      const start=performance.now()
      await panel.querySelector('#isolate-face').onclick()
      result.ms=Math.round(performance.now()-start)
      if(point.mask===0){
        const mask=s.masks[0]
        if(mask.label!=='Face'||!ctx.showRange||panel.querySelector('#point-scope').value!=='0')
          throw Error('Face mask link unavailable.')
        panel.querySelector('#show-range').click()
        if(ctx.showRange)throw Error('Point range is still visible.')
        result.coverage=await coverage(mask.bitmap,w,h,patches,size)
        frames.limited={...s,points:[{...point}]}
        if(image.scene){
          panel.querySelector('#recover-texture').click()
          frames.limitedTexture={...s,points:[{...point}]}
        }
        frames.disabled={...s,masks:[{...mask,enabled:false}]}
      }else{
        result.stage='mask'
        result.error=ctx.notice||'No face mask.'
        result.scope=panel.querySelector('#point-scope')?.value
      }
      const render=(...args)=>Object.fromEntries(Object.entries(frames).map(([k,v])=>[k,read(v,...args)]))
      const full=image.scene?null:render()
      if(full?.disabled)result.disabledExact=full.disabled.every((v,i)=>v===full.base[i])
      if(labels&&full)result.people=comparePeople(labels,full)
      result.patches={}
      for(const [key,[left,top]] of Object.entries(patches)){
        if(left<0||top<0||left+size>w||top+size>h)throw Error('Patch outside the photo.')
        const area=full?Object.fromEntries(Object.entries(full).map(([k,v])=>[k,crop(v,w,left,top,size)])):
          render(left,top,size,size)
        result.patches[key]=comparePatch(area,point,size)
      }
      if(image.scene&&frames.disabled)
        result.disabledExact=Object.values(result.patches).every(p=>!p.disabled.changed)
      return result
    }finally{
      panel.replaceChildren()
      releaseRawFrame(image)
    }
  }
  return {measure,dispose:()=>renderer.dispose()}
}
