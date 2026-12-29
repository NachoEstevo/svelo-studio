import {layerPainter,surface,visible} from './layers.js'
import {previewSpace} from './preview-space.js'
import {exportComposition} from './output.js'
export {layerBounds} from './content.js'
export {blendModes} from '../../lib/compose/document-layer.js'

function reusable({layer,image,mask,clip,children},activeId){
  if(layer.id===activeId)return false
  if(children)return children.every(entry=>reusable(entry,activeId))
  // Brush gestures mutate a canvas during a drag. Only immutable resources
  // can participate in the cached bottom of the stack.
  return Object.isFrozen(layer)&&(!clip||reusable(clip,activeId))&&(!mask&&!image||typeof ImageBitmap!=='undefined'&&
    (!mask||mask instanceof ImageBitmap)&&(!image||image instanceof ImageBitmap))
}

function same(a,b){
  if(a.children)return b.children&&a.layer===b.layer&&a.children.length===b.children.length&&
    a.children.every((child,i)=>same(child,b.children[i]))
  return a.layer===b.layer&&a.image===b.image&&a.mask===b.mask&&
    (a.clip?b.clip&&same(a.clip,b.clip):!b.clip)
}

export function createCompositor(canvas,options={}){
  const colorSpace=previewSpace(canvas,options.colorSpace)
  const painter=layerPainter(colorSpace),backdrop=document.createElement('canvas')
  let previous=[],previousView,revision=0
  function draw(doc,sources,{width=doc.width,height=doc.height}={}){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>16777216){
      throw Error('Choose a smaller composition preview.')
    }
    const ctx=surface(canvas,width,height,false,colorSpace)
    const view={x:0,y:0,width,height,preview:true,sx:width/doc.width,sy:height/doc.height}
    const layers=visible(doc,sources)
    const prefix=layers.findIndex(entry=>!reusable(entry,doc.activeId))
    if(prefix>0&&document.fonts.status==='loaded'){
      const bottom=layers.slice(0,prefix)
      const valid=previous.length===prefix&&width===backdrop.width&&height===backdrop.height&&
        view.sx===previousView.sx&&view.sy===previousView.sy&&bottom.every((entry,i)=>same(entry,previous[i]))
      if(!valid){
        previous=[]
        painter.draw(surface(backdrop,width,height,false,colorSpace),bottom,view)
        previous=bottom
        previousView={sx:view.sx,sy:view.sy}
        revision++
      }
      ctx.drawImage(backdrop,0,0)
      if(layers[prefix].layer.type==='adjustment'){
        view.adjustment=layers[prefix].layer
        view.background=revision
      }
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
  return {draw,exportImage,dispose,colorSpace}
}
