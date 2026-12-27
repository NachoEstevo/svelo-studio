export function selectionPixels(source,width,height) {
  const out=document.createElement('canvas')
  out.width=width
  out.height=height
  try{
    const paint=out.getContext('2d')
    paint.imageSmoothingQuality='high'
    paint.drawImage(source,0,0,width,height)
    return paint.getImageData(0,0,width,height).data
  }finally{out.width=out.height=0}
}

// Use the camera meter only for clearly clipped and unbalanced scenes.
// This exposure belongs to the segmentation guide, never the edit.
export function skyExposure(engine,frame,kind) {
  if(kind!=='sky'||!frame.scene?.clipLevels)return 0
  const {clipped,exposure,peak}=engine.sceneMeter(frame,{rolloff:100})
  if(!(clipped>=.01&&Math.abs(exposure)>=.5))return 0
  const ev=Math.max(-1.5,Math.min(1.5,exposure))
  // Keep the correction inside the measured headroom above diffuse white.
  return peak>=2**Math.abs(ev)?ev:0
}

export async function selectionSource(renderer,frame,settings,kind,signal) {
  async function render(state,maxEdge) {
    signal?.throwIfAborted()
    const blob=await renderer.exportImage(frame,state,{maxEdge,type:'image/png'})
    signal?.throwIfAborted()
    return createImageBitmap(blob)
  }
  // Match the upright, unwarped grid used by photo-anchored brush masks.
  const {rotation,flipX,flipY}=settings
  const upright={rotation,flipX,flipY}
  const exposure=skyExposure(renderer.engine,frame,kind)
  const guide=exposure?{...upright,exposure,contrast:30,recovery:100}:upright
  const image=await render(guide,1536)
  if(exposure>=0)return {image}
  // When darkening a bright sky to find fine branches, preserve the normal
  // scene brightness and the same downsampling path for the context model.
  let original
  try{
    original=await render(upright,1536)
    return {image,skyContext:selectionPixels(original,512,512)}
  }catch(error){
    image.close()
    throw error
  }finally{original?.close()}
}
