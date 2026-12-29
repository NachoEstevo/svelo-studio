import {layerTree} from '../../lib/compose/document-layer.js'
import {layout,paint,place,typeMask} from './content.js'
import {effects} from './effects.js'
import {maskGroup} from './group-mask.js'

export function surface(canvas,width,height,read=false,colorSpace='srgb'){
  if(canvas.width!==width)canvas.width=width
  if(canvas.height!==height)canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:true,colorSpace,willReadFrequently:read})
  if(!ctx||ctx.isContextLost?.())throw Error('Insufficient graphics memory. Try a smaller size.')
  ctx.resetTransform()
  ctx.globalCompositeOperation='source-over'
  ctx.globalAlpha=1
  ctx.clearRect(0,0,width,height)
  ctx.imageSmoothingQuality='high'
  return ctx
}

export function visible(doc,sources){
  function resolve(layer){
    const image=layer.type==='image'?sources.get(layer.asset):null
    const mask=layer.mask?sources.get(layer.mask):null
    if(layer.type==='image'&&!image||layer.mask&&!mask)throw Error('An image or mask is missing. Reload the composition.')
    return {layer,image,mask,box:layout(layer)}
  }
  return layerTree(doc,resolve)

}

// Bound the expensive passes to the transformed layer. Round outwards in
// blocks so a small translation usually reuses the same GPU allocations.
export function affected({layer,box},view,target){
  if(layer.type==='adjustment'){
    return {left:view.x,top:view.y,right:view.x+target.width,bottom:view.y+target.height}
  }
  const angle=(layer.rotation||0)*Math.PI/180
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
  const sigma=(layer.blur||0)*Math.max(view.sx,view.sy)
  const margin=4+4*sigma
  const k=(layer.scale??1)/2
  const w=(box.width*c+box.height*s)*k*view.sx+margin
  const h=(box.height*c+box.width*s)*k*view.sy+margin
  const x=layer.x*view.sx,y=layer.y*view.sy
  let left=x-w,top=y-h,right=x+w,bottom=y+h
  if(box.style?.shadowOpacity){
    const ox=box.style.shadowX*(layer.flipX?-1:1),oy=box.style.shadowY*(layer.flipY?-1:1)
    const dx=(ox*Math.cos(angle)-oy*Math.sin(angle))*2*k*view.sx
    const dy=(ox*Math.sin(angle)+oy*Math.cos(angle))*2*k*view.sy
    const radius=4*box.style.shadowBlur*2*k*Math.max(view.sx,view.sy)
    left+=Math.min(0,dx-radius)
    top+=Math.min(0,dy-radius)
    right+=Math.max(0,dx+radius)
    bottom+=Math.max(0,dy+radius)
  }
  return {
    left:Math.max(view.x,64*Math.floor(left/64)),
    top:Math.max(view.y,64*Math.floor(top/64)),
    right:Math.min(view.x+target.width,64*Math.ceil(right/64)),
    bottom:Math.min(view.y+target.height,64*Math.ceil(bottom/64))
  }
}

// At most twelve sample pairs per pass. Keep wide blurs inexpensive by
// reducing the resolution of the affected area before filtering.
function blurGrid(sigma){
  const factor=2**Math.max(0,Math.floor(Math.log2(sigma/2)))
  return {factor,pad:sigma>0?Math.ceil(3*sigma/factor)+2:0}
}

// Keep intermediate canvases bounded regardless of the number or native size
// of the layers. Every band uses the same sample grid, including blur margins.
export function layerPainter(colorSpace='srgb'){
  const scratch=(canvas,w,h)=>surface(canvas,w,h,false,colorSpace)
  const temp=document.createElement('canvas'),isolated=document.createElement('canvas')
  let gpu,group,blended,lastInput
  let border,lastMask,padded
  const planes=[]

  function textCoverage(mask){
    if(lastMask===mask)return padded
    // A brush updates its canvas in place. Only decoded snapshots are stable.
    border??=document.createElement('canvas')
    lastMask=null
    padded=typeMask(border,mask)
    if(typeof ImageBitmap!=='undefined'&&mask instanceof ImageBitmap)lastMask=mask
    return padded
  }

  function filter(canvas,layer,sigma,key){
    lastInput=null
    gpu??=effects(colorSpace)
    try{
      const output=gpu.filter(canvas,layer,sigma)
      lastInput=key
      return output
    }catch(error){
      // Allow the next paint to recover after a GPU reset.
      gpu.dispose()
      gpu=null
      throw error
    }
  }

  function shadow(base,layer,box,{sx,sy,x,y},mask){
    const sigma=box.style.shadowBlur*layer.scale*Math.max(sx,sy)
    const {factor,pad}=blurGrid(sigma)
    // A shadow can enter the document from outside. Extend the sample
    // grid beyond the canvas, aligned to a shared origin for every strip.
    const left=Math.floor(x/factor)-pad,top=Math.floor(y/factor)-pad
    const w=Math.ceil((x+base.canvas.width)/factor)+pad-left
    const h=Math.ceil((y+base.canvas.height)/factor)+pad-top
    const plane=scratch(isolated,w,h)
    paint(plane,layer,box,null,{sx:sx/factor,sy:sy/factor,x:left,y:top},true,mask)
    const shade=sigma?filter(isolated,{},sigma/factor):isolated
    base.globalAlpha=box.style.shadowOpacity
    base.drawImage(shade,left*factor-x,top*factor-y,w*factor,h*factor)
    base.globalAlpha=1
  }

  function tile(target,{layer,image,mask,box,coverage},view,x,y,w,h){
    const {sx,sy,width,height}=view
    const sigma=(layer.blur||0)*Math.max(sx,sy)
    // Fit the reduction to each full dimension first. A
    // half-filled final texel would fade an otherwise opaque image edge.
    const {factor,pad}=blurGrid(sigma)
    const gridW=Math.ceil(width/factor),gridH=Math.ceil(height/factor)
    const fx=width/gridW,fy=height/gridH
    const left=Math.max(0,Math.floor(x/fx)-pad),top=Math.max(0,Math.floor(y/fy)-pad)
    const tw=Math.min(gridW,Math.ceil((x+w)/fx)+pad)-left
    const th=Math.min(gridH,Math.ceil((y+h)/fy)+pad)-top
    // The last uploaded texture survives a slider drag. Match the exact
    // sampled input. Mask, opacity and grade apply after the upload.
    const graded=layer.brightness||layer.contrast||layer.saturation
    let key
    if(view.preview&&graded&&!sigma){
      if(layer===view.adjustment)key=[view.background,x,y,w,h]
      else if(typeof ImageBitmap!=='undefined'&&image instanceof ImageBitmap)
        key=[image,box.width,box.height,layer.scale,layer.x,layer.y,layer.rotation,layer.flipX,layer.flipY,sx,sy,x,y,w,h]
    }
    const reuse=key&&lastInput&&key.every((v,i)=>v===lastInput[i])
    if(!reuse){
      const base=scratch(temp,tw,th)
      if(layer.type==='adjustment'){
        base.drawImage(target.canvas,x-view.x,y-view.y,w,h,0,0,w,h)
      }else{
        const local={sx:sx/fx,sy:sy/fy,x:left,y:top}
        if(box.style?.shadowOpacity)shadow(base,layer,box,local,coverage)
        // Keep the glyph mask from cutting into the already blurred shadow.
        const face=coverage&&box.style?.shadowOpacity?scratch(isolated,tw,th):base
        paint(face,layer,box,image,local,false,coverage)
        if(face!==base)base.drawImage(isolated,0,0)
      }
    }
    let source=temp
    if(sigma||graded){
      source=filter(reuse?null:temp,layer,sigma/factor,key)
    }
    // Clip the destination, never the source. WebKit otherwise clamps
    // bilinear samples at the inner edge of each crop and ignores the halo.
    if(mask){
      const plane=scratch(isolated,w,h)
      plane.drawImage(source,left*fx-x,top*fy-y,tw*fx,th*fy)
      plane.globalCompositeOperation='destination-in'
      place(plane,layer,box,{sx,sy,x,y})
      plane.drawImage(mask,0,0,box.width,box.height)
      target.drawImage(isolated,x-view.x,y-view.y)
    }else{
      target.save()
      target.beginPath()
      target.rect(x-view.x,y-view.y,w,h)
      target.clip()
      target.drawImage(source,left*fx-view.x,top*fy-view.y,tw*fx,th*fy)
      target.restore()
    }
  }

  function clippedTile(target,entry,view,x,y,w,h){
    const local={...view,x,y}
    const base={...entry,clip:null,layer:{...entry.layer,opacity:1,blend:'source-over'}}
    const top=entry.clip
    group??=document.createElement('canvas')
    const plane=scratch(group,w,h)
    if(!top.layer.blend||top.layer.blend==='source-over'){
      // Evaluate the child inside the original alpha, then apply the
      // base opacity and stack blend just once to the finished group.
      draw(plane,[base,{...top,layer:{...top.layer,blend:'source-atop'}}],local)
    }else{
      // Canvas cannot combine source-atop with a blend mode. Unassociate
      // the base RGB, blend against it at full coverage, then restore its
      // original coverage. This avoids darkening soft edges twice.
      draw(plane,[base],local)
      blended??=document.createElement('canvas')
      const colors=scratch(blended,w,h)
      colors.drawImage(filter(group,{type:'adjustment'},0),0,0)
      draw(colors,[top],local)
      plane.globalCompositeOperation='source-atop'
      plane.drawImage(blended,0,0)
    }
    target.drawImage(group,x-view.x,y-view.y)
  }

  function draw(ctx,layers,view,depth=0){
    for(const entry of layers){
      const {layer,image,mask,box}=entry
      ctx.globalAlpha=layer.opacity??1
      const adjustment=layer.type==='adjustment'
      // The shader unassociates adjusted RGB. Source-atop interpolates
      // against the stack without increasing the alpha of a cutout.
      ctx.globalCompositeOperation=adjustment?'source-atop':layer.blend||'source-over'
      if(entry.children){
        // One bounded scratch buffer per depth, shared by sibling groups.
        // Apply opacity to the merged pixels once, including at soft edges.
        ctx.resetTransform()
        const buffer=planes[depth]??=document.createElement('canvas')
        const {width,height}=ctx.canvas
        for(let dy=0;dy<height;dy+=2048)for(let dx=0;dx<width;dx+=2048){
          const plane=scratch(buffer,Math.min(2048,width-dx),Math.min(2048,height-dy))
          const local={...view,x:view.x+dx,y:view.y+dy}
          draw(plane,entry.children,local,depth+1)
          if(layer.mask)maskGroup(plane,layer.mask,local)
          ctx.drawImage(buffer,dx,dy)
        }
        continue
      }
      const groupedText=box.stroke||box.style?.shadowOpacity||
        box.lines?.length>1&&(layer.opacity<1||layer.blend!=='source-over')
      if(!entry.clip&&!groupedText&&(!mask||adjustment)&&!layer.blur&&!layer.brightness&&!layer.contrast&&!layer.saturation){
        if(!adjustment)paint(ctx,layer,box,image,view)
        continue
      }
      ctx.resetTransform()
      const {left,top,right,bottom}=affected(entry,view,ctx.canvas)
      if(right<=left||bottom<=top)continue
      const render=entry.clip?clippedTile:tile
      const source=!entry.clip&&mask&&layer.type==='text'?{...entry,mask:null,coverage:textCoverage(mask)}:entry
      for(let y=top;y<bottom;y+=2048)for(let x=left;x<right;x+=2048){
        render(ctx,source,view,x,y,Math.min(2048,right-x),Math.min(2048,bottom-y))
      }
    }
    ctx.resetTransform()
    ctx.globalAlpha=1
    ctx.globalCompositeOperation='source-over'
  }

  function dispose(){
    lastInput=null
    gpu?.dispose()
    gpu=null
    temp.width=isolated.width=0
    for(const buffer of planes)buffer.width=0
    if(border)border.width=0
    lastMask=padded=null
    if(group)group.width=0
    if(blended)blended.width=0
  }
  return {draw,dispose}
}
