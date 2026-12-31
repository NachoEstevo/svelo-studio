// Read only the image immediately under the stroke. Keep the original
// footprint if the user brushes a larger area or the guide is unavailable.
export function outlineStroke(engine,source,mask,box,radius){
  if(radius<2.5||!engine||!source)return false
  const {left,top,right,bottom}=box
  const x=Math.max(0,Math.floor(left-radius-3)),y=Math.max(0,Math.floor(top-radius-3))
  const width=Math.min(mask.width,Math.ceil(right+radius+3))-x
  const height=Math.min(mask.height,Math.ceil(bottom+radius+3))-y
  if(Math.min(width,height)<5||Math.max(width,height)>512||width*height>65536)return false
  const crop=document.createElement('canvas')
  crop.width=width
  crop.height=height
  try{
    const ctx=crop.getContext('2d',{willReadFrequently:true})
    if(!ctx)return false
    const sx=source.width/mask.width,sy=source.height/mask.height
    ctx.drawImage(source,x*sx,y*sy,width*sx,height*sy,0,0,width,height)
    const pixels=ctx.getImageData(0,0,width,height)
    const brush=mask.getContext('2d')
    const image=brush.getImageData(x,y,width,height)
    const changed=engine.brushOutline(pixels.data,image.data,width,radius)>0
    if(changed)brush.putImageData(image,x,y)
    // A fresh Quick brush stroke is empty everywhere else. Preserve the
    // original dimensions for exact projection onto a larger RAW master.
    return {width:mask.width,height:mask.height,max:255,pixels:image.data,crop:{x,y,width,height},changed}
  }finally{crop.width=crop.height=0}
}
