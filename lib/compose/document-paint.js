import {check} from './document-layer.js'

export function paintSize(width,height) {
  const factor=Math.min(1,4096/Math.max(width,height),Math.sqrt(12000000/(width*height)))
  return {width:Math.max(1,Math.floor(width*factor)),height:Math.max(1,Math.floor(height*factor))}
}

export function validatePaintSize({width,height}) {
  check(width>0&&height>0&&Math.max(width,height)<=4096&&width*height<=12000000,
    'Paint layers support up to 4,096 px per side and 12 megapixels.')
}

export function paintCanvas({width,height}) {
  validatePaintSize({width,height})
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  if(!canvas.getContext('2d'))throw Error('There isn’t enough memory to paint on this layer.')
  return canvas
}

export function paintBlob(canvas) {
  return new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?resolve(blob):reject(Error('Could not save the paint layer.')),'image/png'))
}

// Store the path in layer pixels. The live preview can be much smaller than
// the PNG. Replay once on the original when the user releases the pointer.
export function paintPath(source,layer,start,{color,diameter,opacity,erase}) {
  const canvas=paintCanvas(source)
  const {width,height}=layer
  const line=new Path2D()
  const radius=diameter/2
  const x=start.x*width,y=start.y*height
  let prevX=x,prevY=y,moved=false
  line.moveTo(x,y)
  function paint(target,base,dirty) {
    const ctx=target.getContext('2d')
    ctx.save()
    if(dirty){
      ctx.beginPath()
      ctx.rect(...dirty)
      ctx.clip()
      ctx.clearRect(...dirty)
    }
    ctx.drawImage(base,0,0)
    ctx.scale(target.width/width,target.height/height)
    ctx.globalCompositeOperation=erase?'destination-out':'source-over'
    ctx.strokeStyle=ctx.fillStyle=color
    ctx.globalAlpha=opacity
    ctx.lineWidth=diameter
    ctx.lineCap=ctx.lineJoin='round'
    // One path per gesture keeps opacity uniform through intersections.
    if(moved)ctx.stroke(line)
    else{
      ctx.beginPath()
      ctx.arc(x,y,radius,0,2*Math.PI)
      ctx.fill()
    }
    ctx.restore()
  }
  paint(canvas,source)
  return {
    canvas,
    draw(point){
      const a=point.x*width,b=point.y*height
      if(a===prevX&&b===prevY)return
      moved=true
      line.lineTo(a,b)
      const kx=canvas.width/width,ky=canvas.height/height
      const left=Math.floor((Math.min(a,prevX)-radius)*kx)-2
      const top=Math.floor((Math.min(b,prevY)-radius)*ky)-2
      const right=Math.ceil((Math.max(a,prevX)+radius)*kx)+2
      const bottom=Math.ceil((Math.max(b,prevY)+radius)*ky)+2
      paint(canvas,source,[left,top,right-left,bottom-top])
      prevX=a
      prevY=b
    },
    render(original){
      const full=paintCanvas(original)
      paint(full,original)
      return full
    }
  }
}
