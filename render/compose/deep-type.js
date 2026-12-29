import {layerTree} from '../../lib/compose/document-layer.js'
import {outputSize} from './output.js'
import {layout} from './content.js'
import {affected,layerPainter,surface} from './layers.js'

// Fonts and letter metrics belong to the document. Rasterize only the type
// overlay here. Photos and clipping children keep their original precision.
export async function typeFrames(doc,maxEdge,signal){
  const frames=new Map(),visible=[]
  layerTree(doc,layer=>{
    if(layer.type==='text')visible.push(layer)
    return {layer}
  })
  if(!visible.length)return frames
  const {width,height}=outputSize(doc,maxEdge)
  const view={sx:width/doc.width,sy:height/doc.height,width,height,x:0,y:0}
  const painter=layerPainter(),canvas=document.createElement('canvas')
  let bytes=0
  try{
    await document.fonts.ready
    for(const original of visible){
      signal?.throwIfAborted()
      const layer={...original,opacity:1,blend:'source-over',brightness:0,contrast:0,saturation:0}
      const entry={layer,box:layout(layer)}
      const {left,top,right,bottom}=affected(entry,view,view)
      const w=Math.max(0,right-left),h=Math.max(0,bottom-top)
      bytes+=w*h*4
      if(bytes>128*1024*1024)throw Error('Text overlays exceed 128 MiB. Choose a smaller long edge.')
      const pixels=new Uint8ClampedArray(w*h*4)
      frames.set(layer.id,{left,top,width:w,height:h,pixels})
      if(!w||!h)continue
      let mask
      try{
        if(layer.mask)entry.mask=mask=await createImageBitmap(layer.mask)
        // Yield between tiles so large posters remain cancelable.
        for(let y=0;y<h;y+=1536)for(let x=0;x<w;x+=1536){
          signal?.throwIfAborted()
          const tw=Math.min(w-x,1536),th=Math.min(h-y,1536)
          const ctx=surface(canvas,tw,th,true)
          painter.draw(ctx,[entry],{...view,x:left+x,y:top+y})
          const tile=ctx.getImageData(0,0,tw,th).data
          if(ctx.isContextLost?.())throw Error('Could not render text at this size.')
          for(let j=0;j<th;j++){
            pixels.set(tile.subarray(j*tw*4,(j+1)*tw*4),4*((y+j)*w+x))
          }
          await new Promise(resolve=>setTimeout(resolve,0))
        }
      }finally{mask?.close()}
    }
    return frames
  }finally{
    canvas.width=0
    painter.dispose()
  }
}
