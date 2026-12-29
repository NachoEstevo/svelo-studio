import {exrHeader} from '../lib/exr.js'
import {geometry,sourceBounds,sourceSize} from './geometry.js'

// Both matrices use the same column-major layout as the live scene shader.
// Fold the optional P3 → linear sRGB conversion into the three camera columns.
function cameraMatrix(plan,space){
  const {balanced:m,output:b}=plan
  if(space==='display-p3')return m
  return m.map((_,i)=>{
    const c=i-i%3,r=i%3
    return m[c]*b[r]+m[c+1]*b[3+r]+m[c+2]*b[6+r]
  })
}

// Pixel centers, relative to the bounded input tile uploaded to Blood.
function sampling(view,tile,rect,w,h){
  const {crop,width,height,matrix:[a,b,c,d]}=view
  const dx=crop.w/width,dy=crop.h/height
  const u=crop.x+(tile.x+.5)*dx-.5,v=crop.y+(tile.y+.5)*dy-.5
  const x=(a*u+c*v+.5)*w-.5-rect.x,y=(b*u+d*v+.5)*h-.5-rect.y
  return [x,y,a*dx*w,b*dx*h,c*dy*w,d*dy*h]
}

function pack(bytes,x,width,tile,values){
  const target=new Float32Array(bytes)
  let offset=0
  for(let row=0;row<tile.h;row++){
    const start=row*(3*width+2)+2+x
    for(let channel=0;channel<3;channel++){
      target.set(values.subarray(offset,offset+tile.w),start+channel*width)
      offset+=tile.w
    }
  }
}

export async function linearRaw(engine,source,settings,{colorSpace='srgb',signal,onProgress}={}){
  signal?.throwIfAborted()
  const {width:w,height:h}=sourceSize(source)
  if(!source.scene||source.rawPreview||!(source.raw16 instanceof Uint16Array)||source.raw16.length!==w*h*4)
    throw Error('OpenEXR requires a full scene-linear RAW development.')
  if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1)throw Error('This device cannot write OpenEXR pixels.')
  // Exclude optical corrections and retouching from both the sample
  // coordinates and tile bounds. Other edits occur after the linear stage.
  const view=geometry(w,h,{...settings,heals:[],optics:null})
  const {width,height}=view
  const parts=[exrHeader(width,height,colorSpace)]
  const matrix=cameraMatrix(engine.scenePlan(settings,source.scene),colorSpace)
  const stride=8+width*12
  const rows=Math.min(96,Math.max(1,Math.floor(4194304/stride)))
  let deadline=performance.now()+12
  for(let y=0;y<height;y+=rows){
    const count=Math.min(rows,height-y)
    const bytes=new ArrayBuffer(stride*count)
    const header=new DataView(bytes)
    for(let i=0;i<count;i++){
      header.setUint32(i*stride,y+i,true)
      header.setUint32(i*stride+4,stride-8,true)
    }
    for(let x=0;x<width;x+=1024){
      signal?.throwIfAborted()
      const tile={x,y,w:Math.min(1024,width-x),h:count}
      const rect=sourceBounds(view,tile,w,h,1)
      const coords=sampling(view,tile,rect,w,h)
      pack(bytes,x,width,tile,engine.linearTile(source.raw16,w,rect,tile,coords,matrix))
      if(performance.now()>=deadline){
        await new Promise(resolve=>setTimeout(resolve,0))
        deadline=performance.now()+12
      }
    }
    parts.push(new Blob([bytes]))
    bytes.transfer?.(0)
    onProgress?.((y+count)/height)
  }
  signal?.throwIfAborted()
  return new Blob(parts,{type:'image/x-exr'})
}
