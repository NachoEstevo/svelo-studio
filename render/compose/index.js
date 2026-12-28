import {layerPainter,surface,visible} from './layers.js'
import {exportComposition} from './output.js'
export {layerBounds} from './content.js'
export {blendModes} from '../../lib/compose/document-layer.js'

function reusable({layer,image,mask}){
  // Brush gestures mutate a canvas during a drag. Only immutable resources
  // can participate in the cached bottom of the stack.
  return Object.isFrozen(layer)&&(!mask&&!image||typeof ImageBitmap!=='undefined'&&
    (!mask||mask instanceof ImageBitmap)&&(!image||image instanceof ImageBitmap))
}

export function createCompositor(canvas){
  const painter=layerPainter(),backdrop=document.createElement('canvas')
  let previous=[],previousView
  function draw(doc,sources,{width=doc.width,height=doc.height}={}){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>16777216){
      throw Error('Choose a smaller composition preview.')
    }
    const ctx=surface(canvas,width,height)
    const view={x:0,y:0,width,height,sx:width/doc.width,sy:height/doc.height}
    const layers=visible(doc,sources)
    const prefix=layers.findIndex(entry=>entry.layer.id===doc.activeId||!reusable(entry))
    if(prefix>0&&document.fonts.status==='loaded'){
      const bottom=layers.slice(0,prefix)
      const valid=previous.length===prefix&&width===backdrop.width&&height===backdrop.height&&
        view.sx===previousView.sx&&view.sy===previousView.sy&&bottom.every(({layer,image,mask},i)=>
          layer===previous[i].layer&&image===previous[i].image&&mask===previous[i].mask)
      if(!valid){
        previous=[]
        painter.draw(surface(backdrop,width,height),bottom,view)
        previous=bottom
        previousView=view
      }
      ctx.drawImage(backdrop,0,0)
      painter.draw(ctx,layers.slice(prefix),view)
    }else{
      previous=[]
      if(backdrop.width)backdrop.width=0
      painter.draw(ctx,layers,view)
    }
  }
  function exportImage(doc,sources,options={}){
    return exportComposition(doc,sources,options)
  }
  function dispose(){
    previous=[]
    backdrop.width=0
    painter.dispose()
  }
  return {draw,exportImage,dispose}
}
