import {prepareSky,skyReady} from './sky.js'

// Strokes use normalized upright coordinates so they can be replayed at any zoom.
const bitmaps=new Map()
export function masksReady(settings) {
  return skyReady(settings.sky)&&!settings.masks?.some(m=>m.type==='brush'&&m.bitmap&&!bitmaps.has(m.bitmap))
}

export async function prepareMasks(settings) {
  if(settings.sky)await prepareSky(settings.sky)
  for(const mask of settings.masks||[]) {
    const url=mask.bitmap
    if(!url||mask.type!=='brush')continue
    if(bitmaps.has(url)) {
      const image=bitmaps.get(url)
      bitmaps.delete(url);bitmaps.set(url,image)
      continue
    }
    if(!url.startsWith('data:image/png;base64,iVBORw0KGgo'))throw Error('Invalid mask bitmap.')
    const bytes=Uint8Array.from(atob(url.split(',')[1].slice(0,32)),c=>c.charCodeAt(0))
    const header=new DataView(bytes.buffer)
    if(Math.max(header.getUint32(16),header.getUint32(20))>2048)throw Error('Mask bitmap is too large.')
    const image=new Image()
    image.src=url
    await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=image.width;canvas.height=image.height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(image,0,0)
    const data=ctx.getImageData(0,0,image.width,image.height)
    for(let i=0;i<data.data.length;i+=4)data.data[i+3]=data.data[i]
    ctx.putImageData(data,0,0)
    bitmaps.set(url,canvas)
    if(bitmaps.size>14)bitmaps.delete(bitmaps.keys().next().value)
  }
}

function stroke(ctx,s) {
  const {width:w,height:h}=ctx.canvas
  const radius=Math.max(1,Math.min(w,h)*s.size/200)
  const tip=document.createElement('canvas')
  tip.width=tip.height=Math.ceil(radius)*2
  const t=tip.getContext('2d'),r=tip.width/2
  const grad=t.createRadialGradient(r,r,0,r,r,r)
  grad.addColorStop(0,'#fff')
  grad.addColorStop(1-Math.max(.001,s.feather/100),'#fff')
  grad.addColorStop(1,'#fff0')
  t.fillStyle=grad;t.fillRect(0,0,r*2,r*2)
  function stamp(x,y,p) {
    const size=radius*(.3+.7*p)
    ctx.globalAlpha=p*s.flow/100
    ctx.drawImage(tip,x-size,y-size,size*2,size*2)
  }
  let prev
  for(const [u,v,p] of s.points) {
    const x=u*w,y=v*h
    if(!prev)stamp(x,y,p)
    else{
      const [ox,oy,op]=prev
      const n=Math.ceil(Math.hypot(x-ox,y-oy)/Math.max(1,radius*.18))
      for(let i=1;i<=n;i++)stamp(ox+(x-ox)*i/n,oy+(y-oy)*i/n,op+(p-op)*i/n)
    }
    prev=[x,y,p]
  }
  ctx.globalAlpha=1
}

function renderBrush(mask,w,h) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')
  if(mask.bitmap){
    const bitmap=bitmaps.get(mask.bitmap)
    if(!bitmap)throw Error('Mask needs to be loaded.')
    ctx.save()
    ctx.scale(w,h)
    ctx.transform(...(mask.bitmapTransform||[1,0,0,1,0,0]))
    ctx.drawImage(bitmap,0,0,1,1)
    ctx.restore()
  }
  for(const s of mask.strokes||[]){
    if(s.mode==='intersect'){
      const layer=document.createElement('canvas')
      layer.width=w;layer.height=h
      stroke(layer.getContext('2d'),s)
      ctx.globalCompositeOperation='destination-in'
      ctx.drawImage(layer,0,0)
    }else{
      ctx.globalCompositeOperation=s.mode==='erase'?'destination-out':'source-over'
      stroke(ctx,s)
    }
  }
  return canvas
}

// Frame the replacement against the painted skyline. Record the visible
// band once so later corrections never move an already positioned sky.
export function skyBand(mask,ratio) {
  if(mask.invert)return [0,1]
  const w=128,h=Math.round(Math.min(256,Math.max(48,w/ratio)))
  const canvas=renderBrush(mask,w,h)
  const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data
  canvas.width=0
  let top=h,bottom=0
  for(let y=0;y<h;y++){
    let row=0
    for(let x=0;x<w;x++)if(rgba[4*(y*w+x)+3]>64)row++
    if(row>1){top=Math.min(y,top);bottom=y+1}
  }
  return top>=bottom?[0,1]:[Math.max(0,top/h-.1),Math.min(1,bottom/h+.1)]
}

export function createBrushes(gl,u) {
  const texture=gl.createTexture()
  const target=gl.TEXTURE_2D_ARRAY
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(target,texture)
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(target,axis,gl.CLAMP_TO_EDGE)
  gl.texImage3D(target,0,gl.RGBA8,1,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  gl.uniform1i(u.paint,3)
  gl.activeTexture(gl.TEXTURE0)
  let size,keys=[]
  function bind(items,aspect) {
    const depth=items.findLastIndex(m=>m.type==='brush')+1
    if(!depth)return
    const w=Math.max(1,Math.round(1536*Math.min(1,aspect)))
    const h=Math.max(1,Math.round(1536*Math.min(1,1/aspect)))
    gl.activeTexture(gl.TEXTURE3)
    try {
      if(size!==[w,h,depth].join()){
        size=[w,h,depth].join()
        gl.texImage3D(target,0,gl.RGBA8,w,h,depth,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
        keys=[]
      }
      items.forEach((m,i)=>{
        if(m.type!=='brush')return
        const key=[m,m.strokes?.length,m.strokes?.at(-1)?.points.length,m.bitmapTransform]
        if(keys[i]&&key.every((part,n)=>keys[i][n]===part))return
        const canvas=renderBrush(m,w,h)
        gl.texSubImage3D(target,0,0,0,i,w,h,1,gl.RGBA,gl.UNSIGNED_BYTE,canvas)
        canvas.width=0
        keys[i]=key
      })
    }finally{gl.activeTexture(gl.TEXTURE0)}
  }
  return {bind, dispose:()=>gl.deleteTexture(texture)}
}

export const rangeShader=`
uniform highp sampler2DArray paint;
uniform vec4 limits[6];
uniform float falloff[6];
vec3 polarLab(vec3 c);
float arc(float d);
float bandWeight(float d,float width,float soft);
float restrictRange(int i,vec3 source) {
    vec4 r=limits[i];
    if(r.w<=0.)return 1.;
    vec3 c=polarLab(source);
    float w=max(.001,falloff[i])*.2;
    float alpha=smoothstep(r.x-w,r.x,c.x)*(1.-smoothstep(r.y,r.y+w,c.x));
    if(r.w<3.1415)alpha*=bandWeight(arc(c.z-r.z),r.w,falloff[i])*smoothstep(.001,.012,c.y);
    return alpha;
}
`
