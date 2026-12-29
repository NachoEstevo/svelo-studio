let ruler,probe
const edgeCache=new Map()

function typeface(ctx,layer){
  const name=layer.font||'DM Sans'
  const face=/^(serif|sans-serif|monospace|system-ui|cursive|fantasy)$/i.test(name)?name:'"'+name+'"'
  ctx.font=(layer.weight||700)+' '+layer.size+'px '+face+', sans-serif'
  ctx.letterSpacing=(layer.tracking||0)+'px'
  ctx.textAlign='left'
  ctx.textBaseline='alphabetic'
}

// WebKit may return the advance width for every glyph, even "I". Estimate
// its actual outside edges once, using a single bounded measurement surface.
function edges(layer,line,m){
  if(m.actualBoundingBoxLeft!==0||m.actualBoundingBoxRight!==m.width)return
  const key=ruler.font+'\n'+ruler.letterSpacing+'\n'+line
  if(edgeCache.has(key))return edgeCache.get(key)
  if(!probe){
    const sheet=document.createElement('canvas')
    sheet.width=1024
    sheet.height=192
    probe=sheet.getContext('2d',{willReadFrequently:true})
    document.fonts.addEventListener('loadingdone',()=>edgeCache.clear())
  }
  const width=m.width+Math.max(0,-(layer.tracking||0))
  const height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent
  const k=Math.min(2,1016/width,184/height)
  const w=Math.ceil(width*k)+8,h=Math.ceil(height*k)+8
  probe.resetTransform()
  probe.clearRect(0,0,w,h)
  typeface(probe,layer)
  probe.setTransform(k,0,0,k,4,4+m.actualBoundingBoxAscent*k)
  probe.fillText(line,0,0)
  const d=probe.getImageData(0,0,w,h).data
  let left=w,right=0
  for(let y=0;y<h;y++){
    const offset=4*w*y+3
    for(let x=0;x<left;x++)if(d[offset+4*x]>=128){left=x;break}
    for(let x=w-1;x>=right;x--)if(d[offset+4*x]>=128){right=x+1;break}
  }
  if(right<=left)return
  const result={left:(4-left)/k,span:(right-left)/k}
  if(edgeCache.size>=64)edgeCache.delete(edgeCache.keys().next().value)
  edgeCache.set(key,result)
  return result
}

// Work in document pixels. Count ink overhang as well as the advance so
// italic glyphs, accents and descenders stay inside the editable bounds.
export function layout(layer){
  if(layer.type!=='text')return {width:layer.width,height:layer.height}
  ruler??=document.createElement('canvas').getContext('2d')
  typeface(ruler,layer)
  const step=(layer.lineHeight||1.15)*layer.size
  const sample=ruler.measureText('Hg')
  const ascent=sample.actualBoundingBoxAscent||layer.size*.75
  const descent=sample.actualBoundingBoxDescent||layer.size*.2
  // Existing documents use the original line box. Opt in on new text so
  // a capital-only title can sit on its visual center without shifting
  // older projects. Preserve deliberate indentation and empty lines.
  const tight=layer.inkBounds===true
  let width=1,top=tight?Infinity:-ascent,bottom=tight?-Infinity:descent
  const lines=String(layer.text||'').split(/\r\n?|\n/).map((line,i,all)=>{
    const m=ruler.measureText(line)
    const ink=tight&&m.actualBoundingBoxAscent+m.actualBoundingBoxDescent>0
    let left=Math.max(0,m.actualBoundingBoxLeft||0)
    let span=left+Math.max(m.actualBoundingBoxRight||0,m.width)
    if(ink&&line.trim()===line&&m.actualBoundingBoxLeft+m.actualBoundingBoxRight>0){
      const measured=all.length<=16?edges(layer,line,m):null
      left=measured?.left??m.actualBoundingBoxLeft
      span=measured?.span??left+m.actualBoundingBoxRight
    }
    width=Math.max(width,span)
    const above=ink?m.actualBoundingBoxAscent:tight?ascent:m.actualBoundingBoxAscent||0
    const below=ink?m.actualBoundingBoxDescent:Math.max(descent,m.actualBoundingBoxDescent||0)
    top=Math.min(top,i*step-above)
    bottom=Math.max(bottom,i*step+below)
    return {line,span,left,y:i*step}
  })
  const style=layer.style
  const stroke=style?.strokeOpacity>0?style.strokeWidth:0
  const offset=layer.align==='left'?0:layer.align==='right'?1:.5
  for(const item of lines){
    item.x=stroke+item.left+(width-item.span)*offset
    item.y+=stroke-top
  }
  return {width:width+2*stroke,height:bottom-top+2*stroke,lines,stroke,style}
}

export function layerBounds(layer){
  const {width,height}=layout(layer)
  return {width,height}
}

// Local origin at the top left, with rotation and flips around the center.
export function place(ctx,layer,box,view){
  ctx.setTransform(view.sx,0,0,view.sy,-view.x,-view.y)
  ctx.translate(layer.x,layer.y)
  ctx.rotate((layer.rotation||0)*Math.PI/180)
  const scale=layer.scale??1
  ctx.scale(layer.flipX?-scale:scale,layer.flipY?-scale:scale)
  ctx.translate(-box.width/2,-box.height/2)
}

export function paint(ctx,layer,box,image,view,shadow=false,mask){
  place(ctx,layer,box,view)
  if(layer.type==='image'){
    ctx.drawImage(image,0,0,box.width,box.height)
    return
  }
  ctx.fillStyle=layer.color||'#ffffff'
  if(layer.type==='fill')ctx.fillRect(0,0,box.width,box.height)
  if(layer.type==='text'){
    const {style,lines,stroke}=box
    typeface(ctx,layer)
    if(shadow){
      ctx.translate(style.shadowX,style.shadowY)
      ctx.fillStyle=style.shadowColor
    }
    if(stroke){
      // Draw underneath every line. The fill covers the inner half of
      // the stroke, leaving the requested thickness outside the glyph.
      ctx.strokeStyle=shadow?style.shadowColor:style.strokeColor
      ctx.lineWidth=2*stroke
      ctx.lineJoin='round'
      const alpha=ctx.globalAlpha
      ctx.globalAlpha=alpha*style.strokeOpacity
      for(const {line,x,y} of lines)ctx.strokeText(line,x,y)
      ctx.globalAlpha=alpha
    }
    for(const {line,x,y} of lines)ctx.fillText(line,x,y)
    if(mask){
      // Erase the combined fill and outline once, in local type bounds.
      // For a shadow the translation above also moves the mask, so only
      // the remaining ink casts a shadow, even beyond the original bounds.
      ctx.globalCompositeOperation='destination-in'
      const dx=mask.pad*box.width/mask.width,dy=mask.pad*box.height/mask.height
      ctx.drawImage(mask.image,-dx,-dy,box.width+2*dx,box.height+2*dy)
    }
  }
}

// Tight type bounds run through antialiased edge pixels. Clamp the mask's
// outer texels beyond that box, keeping the original sample positions so
// revealing the entire layer leaves the edges of unpainted letters intact.
export function typeMask(canvas,mask){
  const {width,height}=mask
  // Bound the scratch allocation even for unusually large imported masks.
  if(Math.max(width,height)>3072)return {image:mask,width,height,pad:0}
  const pad=64
  if(canvas.width!==width+2*pad)canvas.width=width+2*pad
  if(canvas.height!==height+2*pad)canvas.height=height+2*pad
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingEnabled=false
  const slices=n=>[[0,1,0,pad],[0,n,pad,n],[n-1,1,n+pad,pad]]
  for(const [x,w,left,dw] of slices(width))for(const [y,h,top,dh] of slices(height))
    ctx.drawImage(mask,x,y,w,h,left,top,dw,dh)
  return {image:canvas,width,height,pad}
}
