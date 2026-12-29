// Serialized by Playwright. Keep the exact same binary silhouette for
// known-background quality and interleaved timing runs.
export async function streetInput({id,polygons,shift=0}){
  const image=await createImageBitmap(await (await fetch('/street/'+id)).blob())
  const {width,height}=image
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0)
  image.close()
  const clean=ctx.getImageData(0,0,width,height)
  const pixels=clean.data.slice(),source={width,height,max:255,pixels}
  ctx.clearRect(0,0,width,height)
  for(const polygon of polygons){
    ctx.beginPath()
    for(let i=0;i<polygon.length;i+=2)ctx.lineTo(polygon[i]+shift,polygon[i+1])
    ctx.fill()
  }
  const alpha=ctx.getImageData(0,0,width,height).data
  const mask={...source,pixels:alpha}
  const inside=[]
  for(let i=0;i<alpha.length;i+=4){
    alpha[i+3]=alpha[i+3]>=128?255:0
    if(!alpha[i+3])continue
    inside.push(i)
    if(shift){
      pixels[i]=pixels[i+2]=255
      pixels[i+1]=0
    }
  }
  return {source,mask,clean,inside}
}
