import {addLayer,createLayer,updateLayer} from '../../lib/compose/document.js'
import {assetSize} from '../../lib/compose/archive.js'
import {paintSize,paintCanvas,paintBlob,paintPath,validatePaintSize} from '../../lib/compose/document-paint.js'
import {release} from './media.js'

export function canPaint(s) {
  const layer=s.layer
  return layer.type==='image'&&layer.paint===true&&layer.visible&&!layer.locked
}

export async function blankPaint(width,height,signal) {
  signal.throwIfAborted()
  const canvas=paintCanvas(paintSize(width,height))
  let asset
  try{asset=await paintBlob(canvas)}
  finally{release(canvas)}
  signal.throwIfAborted()
  return createLayer('image',{width,height,name:'Paint',asset,paint:true})
}

export function addPaint(s) {
  return s.run('Creating paint layer',async signal=>{
    const layer=await blankPaint(s.doc.width,s.doc.height,signal)
    await s.load(addLayer(s.doc,layer),'Add paint layer',signal,false)
    s.setTool('paint')
  })
}

async function saveStroke(s,layer,path,erase,signal) {
  const {width,height}=await assetSize(layer.asset)
  validatePaintSize({width,height})
  signal.throwIfAborted()
  let canvas=path.canvas
  if(canvas.width!==width||canvas.height!==height){
    const original=await createImageBitmap(layer.asset)
    try{
      signal.throwIfAborted()
      canvas=path.render(original)
    }finally{original.close()}
  }
  // Reuse the preview surface while encoding the original. The next paint
  // gesture always starts from the full PNG, even after a cache rebalance.
  let asset
  try{
    const encoding=paintBlob(canvas)
    if(canvas!==path.canvas){
      const ctx=path.canvas.getContext('2d')
      ctx.globalCompositeOperation='copy'
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(canvas,0,0,path.canvas.width,path.canvas.height)
    }
    asset=await encoding
  }finally{if(canvas!==path.canvas)release(canvas)}
  signal.throwIfAborted()
  const next=updateLayer(s.doc,layer.id,{asset})
  s.sources.set(asset,path.canvas)
  try{await s.load(next,erase?'Erase paint':'Brush stroke',signal,false)}
  catch(error){s.sources.delete(asset);throw error}
}

export function paintStroke(s,point,zoom,erase) {
  if(!canPaint(s))throw Error('Select a visible, unlocked paint layer.')
  const layer=s.layer,p=s.prefs
  const path=paintPath(s.sources.get(layer.asset),layer,point,{
    color:p.paintColor,diameter:p.paintSize/(layer.scale*zoom),opacity:p.paintOpacity/100,erase
  })
  s.painting=path.canvas
  s.board.paint()
  return {
    draw(to){
      path.draw(to)
      s.board.paint()
    },
    async finish(cancel){
      try{
        if(!cancel&&p.paintOpacity>0)await s.run('Saving paint',signal=>saveStroke(s,layer,path,erase,signal))
      }finally{
        s.painting=null
        if(s.sources.get(s.layer.asset)!==path.canvas)release(path.canvas)
        s.board.paint()
      }
    }
  }
}
