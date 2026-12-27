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

function context(w,h) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  // Keep the rasterization backend stable across repeated alpha reads.
  const ctx=canvas.getContext('2d',{willReadFrequently:false})
  if(!ctx)throw Error('There isn’t enough memory to draw this mask.')
  return ctx
}

// Retain the tip only while the current stroke is growing. Stamping the
// adjoining segments in the same order keeps pressure and flow reproducible.
function stroke(ctx,s,start=0,tip) {
  const {width:w,height:h}=ctx.canvas
  const radius=Math.max(1,Math.min(w,h)*s.size/200)
  if(!tip){
    const r=Math.ceil(radius)
    const t=context(2*r,2*r)
    const grad=t.createRadialGradient(r,r,0,r,r,r)
    grad.addColorStop(0,'#fff')
    grad.addColorStop(1-Math.max(.001,s.feather/100),'#fff')
    grad.addColorStop(1,'#fff0')
    t.fillStyle=grad;t.fillRect(0,0,r*2,r*2)
    tip=t.canvas
  }
  let left=w,top=h,right=0,bottom=0
  function stamp(x,y,p) {
    const size=radius*(.3+.7*p)
    ctx.globalAlpha=p*s.flow/100
    ctx.drawImage(tip,x-size,y-size,size*2,size*2)
    left=Math.min(left,x-size)
    top=Math.min(top,y-size)
    right=Math.max(right,x+size)
    bottom=Math.max(bottom,y+size)
  }
  for(let j=start;j<s.points.length;j++){
    const [u,v,p]=s.points[j],x=u*w,y=v*h
    if(!j)stamp(x,y,p)
    else{
      const [a,b,op]=s.points[j-1],ox=a*w,oy=b*h
      const n=Math.ceil(Math.hypot(x-ox,y-oy)/Math.max(1,radius*.18))
      for(let i=1;i<=n;i++)stamp(ox+(x-ox)*i/n,oy+(y-oy)*i/n,op+(p-op)*i/n)
    }
  }
  ctx.globalAlpha=1
  const x=Math.max(0,Math.floor(left)-2),y=Math.max(0,Math.floor(top)-2)
  const width=Math.min(w,Math.ceil(right)+2)-x,height=Math.min(h,Math.ceil(bottom)+2)-y
  return {tip,area:[x,y,width,height]}
}

// Leave tip disposal to Canvas. Resizing a stamp before the pending draw
// list is consumed can change pressure rounding in WebKit.
function release(state){
  if(!state)return
  for(const canvas of [state.base?.canvas,state.layer?.canvas])if(canvas)canvas.width=0
  state.layer=state.base=state.tip=null
}

function paint(state,s,start=0) {
  if(!start)release(state)
  const {width:w,height:h}=state.ctx.canvas
  if(s.mode==='intersect'&&!start){
    state.base=state.ctx
    state.ctx=context(w,h)
    state.layer=context(w,h)
  }
  const {ctx,layer,base}=state
  ctx.globalCompositeOperation=s.mode==='erase'?'destination-out':'source-over'
  const {area,tip}=stroke(layer||ctx,s,start,state.tip)
  state.tip=tip
  if(!layer)return area
  // Keep an untouched base. Extending an intersection must be able to
  // reveal pixels that were outside the stroke in the previous frame.
  const region=start?area:[0,0,w,h]
  if(region[2]>0&&region[3]>0){
    ctx.save()
    ctx.beginPath()
    ctx.rect(...region)
    ctx.clip()
    ctx.clearRect(...region)
    ctx.drawImage(base.canvas,0,0)
    ctx.globalCompositeOperation='destination-in'
    ctx.drawImage(layer.canvas,0,0)
    ctx.restore()
  }
  return region
}

function renderBrush(mask,w,h) {
  const ctx=context(w,h)
  if(mask.bitmap){
    const bitmap=bitmaps.get(mask.bitmap)
    if(!bitmap)throw Error('Mask needs to be loaded.')
    ctx.save()
    ctx.scale(w,h)
    ctx.transform(...(mask.bitmapTransform||[1,0,0,1,0,0]))
    ctx.drawImage(bitmap,0,0,1,1)
    ctx.restore()
  }
  const state={ctx}
  for(const s of mask.strokes||[])paint(state,s)
  return state
}

// Frame the replacement against the painted skyline. Record the visible
// band once so later corrections never move an already positioned sky.
export function skyBand(mask,ratio) {
  if(mask.invert)return [0,1]
  const w=128,h=Math.round(Math.min(256,Math.max(48,w/ratio)))
  const state=renderBrush(mask,w,h)
  const canvas=state.ctx.canvas
  release(state)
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

// Completed strokes are immutable. Undo replaces the mask, orientation
// replaces the point arrays, and only the current stroke grows in place.
function brushKey(m) {
  const count=m.strokes?.length||0
  const last=m.strokes?.at(-1)
  return {m,bitmap:m.bitmap,transform:m.bitmapTransform,count,last,points:last?.points,
    length:last?.points.length,size:last?.size,flow:last?.flow,feather:last?.feather,mode:last?.mode}
}

function updateStart(old,key){
  if(!old||key.m!==old.m||key.bitmap!==old.bitmap||key.transform!==old.transform)return
  if(key.count===old.count+1&&key.m.strokes.at(-2)===old.last&&
    old.last?.points===old.points&&old.points?.length===old.length)return 0
  if(key.count!==old.count||key.last!==old.last||key.points!==old.points||
    key.mode!==old.mode||key.size!==old.size||key.feather!==old.feather||key.flow!==old.flow)return
  if(key.length===old.length)return -1
  if(key.length>old.length)return old.length
}

// A thumbnail or tiled export receives its own immutable settings copy.
// Reuse identical coverage without displacing the editable stroke cache.
function sameCoverage(old,key) {
  if(!old||old.count!==key.count||old.length!==key.length||old.bitmap!==key.bitmap)return false
  if(old.exported===key.m)return true
  if(updateStart(old,brushKey(old.m))!==-1)return false
  if(JSON.stringify(old.transform)!==JSON.stringify(key.transform)||
      JSON.stringify(old.m.strokes)!==JSON.stringify(key.m.strokes))return false
  old.exported=key.m
  return true
}

export function createBrushes(gl,u) {
  const texture=gl.createTexture()
  const target=gl.TEXTURE_2D_ARRAY
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(target,texture)
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(target,axis,gl.CLAMP_TO_EDGE)
  gl.texImage3D(target,0,gl.R8,1,1,1,0,gl.RED,gl.UNSIGNED_BYTE,null)
  gl.uniform1i(u.paint,3)
  gl.activeTexture(gl.TEXTURE0)
  let size,keys=[],active
  function clear(){
    if(active){
      release(active)
      active.ctx.canvas.width=0
      active=null
    }
  }
  function upload(i,[x,y,w,h]){
    if(w<=0||h<=0)return
    const rgba=active.ctx.getImageData(x,y,w,h).data
    const alpha=new Uint8Array(w*h)
    for(let j=0;j<alpha.length;j++)alpha[j]=rgba[j*4+3]
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
    try{gl.texSubImage3D(target,0,x,y,i,w,h,1,gl.RED,gl.UNSIGNED_BYTE,alpha)}
    finally{gl.pixelStorei(gl.UNPACK_ALIGNMENT,4)}
  }
  function bind(items,aspect,exporting) {
    const depth=items.findLastIndex(m=>m.type==='brush')+1
    if(!depth&&!size)return
    const w=depth?Math.max(1,Math.round(1536*Math.min(1,aspect))):1
    const h=depth?Math.max(1,Math.round(1536*Math.min(1,1/aspect))):1
    gl.activeTexture(gl.TEXTURE3)
    try {
      const next=depth?[w,h,depth].join():null
      if(size!==next){
        clear()
        gl.texImage3D(target,0,gl.R8,w,h,depth||1,0,gl.RED,gl.UNSIGNED_BYTE,null)
        keys=[]
        size=next
      }
      items.forEach((m,i)=>{
        if(m.type!=='brush'){
          if(active&&active.key===keys[i])clear()
          keys[i]=null
          return
        }
        const key=brushKey(m)
        const start=updateStart(keys[i],key)
        if(start===-1||exporting&&sameCoverage(keys[i],key))return
        let area
        if(start!==undefined&&active&&active.key===keys[i]){
          area=paint(active,key.last,start)
        }else{
          clear()
          active=renderBrush(m,w,h)
          area=[0,0,w,h]
        }
        upload(i,area)
        active.key=keys[i]=key
      })
    }finally{gl.activeTexture(gl.TEXTURE0)}
  }
  return {bind,dispose(){clear();gl.deleteTexture(texture)}}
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
