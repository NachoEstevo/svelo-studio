import {affected,layerPainter,surface,visible} from './layers.js'
import {writePsd} from './psd-writer.js'

function rasterLayers(entries,view){
  const result=[]
  for(const [i,entry] of entries.entries()){
    const {layer,children}=entry
    if(layer.type==='adjustment'){
      // Adjustments operate on the already composited backdrop. Collapse
      // only the affected prefix, leaving layers above it independent.
      if(layer.brightness||layer.contrast||layer.saturation){
        result.length=0
        result.push({name:layer.name+' (merged)',opacity:1,blend:'source-over',
          left:0,top:0,width:view.width,height:view.height,entries:entries.slice(0,i+1)})
      }
      continue
    }
    const {left,top,right,bottom}=children?{left:0,top:0,right:view.width,bottom:view.height}:
      affected(entry,view,view)
    if(right<=left||bottom<=top)continue
    // Apply stack opacity and blend in the PSD record, exactly once.
    const isolated={...entry,layer:{...layer,opacity:1,blend:'source-over'}}
    result.push({name:layer.name,opacity:layer.opacity,blend:layer.blend,
      left,top,width:right-left,height:bottom-top,entries:[isolated]})
  }
  return result
}

function split(data,planes,merged){
  const size=data.length/4
  for(let c=0;c<4;c++){
    const channel=new Uint8Array(size)
    for(let i=0;i<size;i++){
      const value=data[4*i+c],alpha=data[4*i+3]
      // PSD readers remove a white matte from the merged preview only.
      channel[i]=merged&&c<3&&alpha<255?Math.round(255+(value-255)*alpha/255):value
    }
    planes[c].push(new Blob([channel]))
  }
}

export async function exportPsd(doc,sources,{signal,onProgress}={}){
  signal?.throwIfAborted()
  const {width,height}=doc
  const view={x:0,y:0,width,height,sx:1,sy:1}
  const entries=visible(doc,sources)
  const layers=rasterLayers(entries,view)
  if(!layers.length)throw Error('Show a layer on the canvas before exporting a PSD.')
  const merged={left:0,top:0,width,height,entries}
  const targets=[...layers,merged]
  const pixels=targets.reduce((sum,t)=>sum+t.width*t.height,0)
  if(4*pixels+2048*targets.length>512*1024*1024){
    throw Error('This PSD would exceed 512 MiB. Hide layers or use a smaller canvas.')
  }
  const canvas=document.createElement('canvas'),painter=layerPainter()
  let done=0,deadline=performance.now()+20
  try{
    for(const target of targets){
      const planes=[[],[],[],[]]
      const rows=Math.max(1,Math.floor(1048576/target.width))
      for(let dy=0;dy<target.height;dy+=rows){
        signal?.throwIfAborted()
        const h=Math.min(rows,target.height-dy)
        const ctx=surface(canvas,target.width,h,true)
        painter.draw(ctx,target.entries,{...view,x:target.left,y:target.top+dy})
        split(ctx.getImageData(0,0,target.width,h).data,planes,target===merged)
        done+=target.width*h
        onProgress?.(done/pixels)
        if(performance.now()>=deadline){
          await new Promise(resolve=>setTimeout(resolve,0))
          deadline=performance.now()+20
        }
      }
      target.channels=planes.map(parts=>new Blob(parts))
    }
    signal?.throwIfAborted()
    return writePsd(width,height,layers,merged.channels)
  }finally{
    canvas.width=0
    painter.dispose()
  }
}
