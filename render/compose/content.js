let ruler

function typeface(ctx,layer){
  const name=layer.font||'DM Sans'
  const face=/^(serif|sans-serif|monospace|system-ui|cursive|fantasy)$/i.test(name)?name:'"'+name+'"'
  ctx.font=(layer.weight||700)+' '+layer.size+'px '+face+', sans-serif'
  ctx.letterSpacing=(layer.tracking||0)+'px'
  ctx.textAlign='left'
  ctx.textBaseline='alphabetic'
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
  let width=1,top=-ascent,bottom=descent
  const lines=String(layer.text||'').split(/\r\n?|\n/).map((line,i)=>{
    const m=ruler.measureText(line)
    const left=Math.max(0,m.actualBoundingBoxLeft)
    const span=left+Math.max(m.actualBoundingBoxRight,m.width)
    width=Math.max(width,span)
    top=Math.min(top,i*step-m.actualBoundingBoxAscent)
    bottom=Math.max(bottom,i*step+Math.max(descent,m.actualBoundingBoxDescent))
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

export function paint(ctx,layer,box,image,view,shadow=false){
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
  }
}
