import {snapshot,check} from './document-layer.js'

// Geometry is independent of tone, color, retouching and local corrections.
// A crop can move without changing the layer's dimensions.
export function developLink(id,settings={}){
  const {crop={},optics={}}=settings
  const values=[settings.rotation||0,!!settings.flipX,!!settings.flipY,settings.straighten||0,
    crop.x||0,crop.y||0,crop.w??1,crop.h??1,optics.distortion||0,optics.vertical||0,optics.horizontal||0]
  return {id,geometry:JSON.stringify(values)}
}

export function aligned(layer,image){
  return layer.link?.id===image.link?.id&&layer.link?.geometry===image.link?.geometry&&
    image.width===layer.width&&image.height===layer.height
}

export function linkedTargets(doc,layer){
  if(!layer.link)return [layer]
  return doc.layers.filter(l=>!l.locked&&l.link?.id===layer.link.id)
}

export function refreshLinked(doc,image,all=false){
  const layer=doc.layers.find(l=>l.id===doc.activeId)
  check(image.type==='image'&&image.link&&!image.paint&&layer.type==='image'&&!layer.locked&&!layer.paint)
  const targets=new Set(all?linkedTargets(doc,layer):[layer])
  const layers=doc.layers.map(l=>{
    if(!targets.has(l))return l
    check(!l.mask||aligned(l,image),'The source framing changed. Add it as a new layer to protect the mask.')
    // Keep a replacement centered at the original position with the same
    // longest edge, preserving each instance's rotation, flips and clipping.
    const scale=l.scale*Math.max(l.width,l.height)/Math.max(image.width,image.height)
    const {repairOf,...original}=l
    return {...original,asset:image.asset,width:image.width,height:image.height,link:image.link,
      scale:l.width===image.width&&l.height===image.height?l.scale:scale}
  })
  return snapshot({...doc,layers})
}
