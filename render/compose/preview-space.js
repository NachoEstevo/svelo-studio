const colorSpace='display-p3'

function patches(){
  const canvas=document.createElement('canvas')
  canvas.width=4
  canvas.height=2
  const ctx=canvas.getContext('2d',{colorSpace})
  if(ctx?.getContextAttributes?.().colorSpace!==colorSpace)return
  // An sRGB round trip clips the first patch. The second detects channels
  // being relabeled without conversion, including ordinary CSS fill colors.
  ctx.fillStyle='color(display-p3 1 .15 .2)'
  ctx.fillRect(0,0,2,2)
  ctx.fillStyle='#ff0000'
  ctx.fillRect(2,0,2,2)
  return canvas
}

function preserved(canvas){
  const copy=document.createElement('canvas')
  copy.width=4
  copy.height=2
  const ctx=copy.getContext('2d',{colorSpace,willReadFrequently:true})
  ctx.drawImage(canvas,0,0)
  const pixels=ctx.getImageData(0,0,4,1,{colorSpace})
  return pixels.colorSpace===colorSpace&&[255,38,51,255,255,38,51,255,234,51,35,255]
    .every((n,i)=>Math.abs(pixels.data[i]-n)<=3)
}

export function previewSpace(canvas,requested){
  if(requested===colorSpace){
    try{
      const sample=patches()
      if(!sample||!preserved(sample)||new ImageData(1,1,{colorSpace}).colorSpace!==colorSpace)return 'srgb'
      // Keep the GPU preference explicit on the first request. Subsequent
      // calls cannot change it, even when the canvas dimensions change.
      const ctx=canvas.getContext('2d',{colorSpace,willReadFrequently:false})
      if(ctx?.getContextAttributes?.().colorSpace===colorSpace)return colorSpace
    }catch{} // Leave an unsupported destination in its default space.
  }
  return 'srgb'
}

// WebKit can expose a P3 WebGL buffer but clip its pixels through sRGB on
// drawImage. Test the actual shader and copy once, before the first effect.
// On that path, copy the tile's straight RGBA bytes into tagged ImageData.
export function p3Transfer(gl,filter){
  for(const prop of ['unpackColorSpace','drawingBufferColorSpace']){
    try{if(prop in gl)gl[prop]=colorSpace}
    catch{} // The patch test also handles read-only sRGB implementations.
  }
  const sample=patches()
  const result=filter(sample,{},0)
  if(preserved(result))return
  const pixel=new Uint8Array(4)
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  const rawInput=Math.abs(pixel[1]-38)>3
  const copy=document.createElement('canvas')
  const ctx=copy.getContext('2d',{colorSpace})
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false)
  let frame,bytes
  function read(width,height){
    if(copy.width!==width||copy.height!==height||!frame){
      copy.width=width
      copy.height=height
      frame=new ImageData(width,height,{colorSpace})
      bytes=new Uint8Array(frame.data.buffer)
    }
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
    ctx.putImageData(frame,0,0)
    return copy
  }
  return {read,rawInput,dispose(){copy.width=0;frame=bytes=null}}
}
