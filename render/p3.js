// Read explicit P3 bytes. WebGL may convert a canvas or image upload to
// sRGB regardless of the drawing buffer's presentation color space.
export function p3Context(canvas) {
  const ctx=canvas.getContext('2d',{colorSpace:'display-p3',willReadFrequently:true})
  if(ctx?.getContextAttributes?.().colorSpace!=='display-p3')throw Error('This browser cannot decode Display P3 image data.')
  return ctx
}

export function uploadP3(gl,texture,source) {
  let canvas=source
  if(!source.getContext){
    canvas=document.createElement('canvas')
    canvas.width=source.naturalWidth
    canvas.height=source.naturalHeight
    p3Context(canvas).drawImage(source,0,0)
  }
  const {width,height}=canvas
  const pixels=p3Context(canvas).getImageData(0,0,width,height,{colorSpace:'display-p3'})
  if(canvas!==source)canvas.width=0
  if(pixels.colorSpace!=='display-p3')throw Error('Display P3 readback unavailable.')
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels.data)
  if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to upload the Display P3 image.')
}
