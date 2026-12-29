// Keep the PNG profile during resizing. Transferring an ImageBitmap avoids
// an intermediate sRGB canvas and a second copy of the full-size raster.
self.onmessage=async ({data:{blob,width,height}})=>{
  try{
    const image=await createImageBitmap(blob,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'})
    if(image.width===width&&image.height===height){
      self.postMessage(image,[image])
      return
    }
    image.close()
  }catch{/* The editor keeps its initial frame if bitmap transfer is unavailable. */}
  self.postMessage(null)
}
