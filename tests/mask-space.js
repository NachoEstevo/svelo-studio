import {createRenderer} from '../render/index.js'
import {prepareMasks} from '../render/brush.js'
import {geometry} from '../render/geometry.js'
import {maskPrompt} from '../render/mask-space.js'
import {frameToSensor,sensorToFrame} from '../lib/optics.js'
import {newMask,transform} from '../lib/geo.js'
import {defaults} from '../lib/settings.js'

const canvas=document.querySelector('canvas'),log=document.querySelector('pre')
function check(ok,text) {
  if(!ok)throw Error(text)
  log.textContent+='✓ '+text+'\n'
}
function solid(w,h,color) {
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  const ctx=c.getContext('2d')
  ctx.fillStyle=color
  ctx.fillRect(0,0,w,h)
  return c
}

const s=defaults(),w=2664,h=1776
const source=solid(w,h,'#706968')
const matte=solid(900,600,'black')
const paint=matte.getContext('2d')
paint.fillStyle='white'
paint.fillRect(270,210,81,72)
const mask={...newMask('brush',s.crop),exposure:1.75,bitmap:matte.toDataURL()}
mask.strokes.push({mode:'add',size:10,flow:100,feather:1,points:[[.58,.52,1]]})
s.masks.push(mask)
const preview={maskOverlay:0,selectionStyle:2}
let r

function checkAlignment(label) {
  const view=geometry(w,h,s)
  r.draw(s,preview)
  const gl=canvas.getContext('webgl2')
  const data=new Uint8Array(view.width*view.height*4)
  gl.readPixels(0,0,view.width,view.height,gl.RGBA,gl.UNSIGNED_BYTE,data)
  let count=0,hit=0,miss=0,extra=0
  for(let j=1;j<view.height;j+=5)for(let i=1;i<view.width;i+=5){
    const [x,y]=frameToSensor(view,(i+.5)/view.width,(j+.5)/view.height)
    const inside=(x>.30&&x<.39&&y>.35&&y<.47)||Math.hypot((x-.58)*w/h,y-.52)<.05
    const actual=data[4*((view.height-j-1)*view.width+i)]>=128
    count++
    if(inside&&actual)hit++
    else if(inside)miss++
    else if(actual)extra++
  }
  const score=hit/(hit+miss+extra)
  check(score>.975&&hit>300,label+' · '+(100*score).toFixed(2)+'% overlap at '+count+' pixels')
}

try{
  r=await createRenderer(canvas)
  r.display.set('srgb')
  r.setSource(source)
  await prepareMasks(s)
  checkAlignment('Original')
  s.straighten=15
  checkAlignment('Straighten')
  const aligned=geometry(w,h,s)
  const [tx,ty]=sensorToFrame(aligned,.345,.41)
  const legacy={...mask}
  delete legacy.anchor
  s.masks.push(legacy)
  r.draw(s,{...preview,maskOverlay:1})
  check(r.sample(.345,.41)[0]>250&&r.sample(tx,ty)[0]<4,'Legacy bitmap stays at the original frame coordinates')
  mask.links=[{index:1,op:'subtract'}]
  r.draw(s,preview)
  check(r.sample(tx,ty)[0]>250&&r.sample(.345,.41)[0]<4,'A photo mask can subtract an earlier frame mask')
  delete mask.links
  s.masks.pop()
  Object.assign(s.optics,{distortion:-34,vertical:19,horizontal:-23,redCA:48,blueCA:-54})
  checkAlignment('Lens and perspective')
  s.crop={x:.1,y:.04,w:.83,h:.89}
  checkAlignment('Asymmetric crop')
  transform(s,'right')
  transform(s,'flipY')
  checkAlignment('Rotated and mirrored')
  s.optics.distortion=55
  checkAlignment('Barrel correction')
  const view=geometry(w,h,s)
  const [u,v]=sensorToFrame(view,.58,.52)
  const p=maskPrompt(source,s,{x:s.crop.x+u*s.crop.w,y:s.crop.y+v*s.crop.h})
  const q=mask.strokes[0].points[0]
  check(Math.hypot(p.x-q[0],p.y-q[1])<1e-6,'Picking the transformed spot finds the same brush center')
  r.draw(s)
  const active=r.sample(u,v)
  check(active[0]>145,'The edited preview follows the source feature')
  const blob=await r.exportImage(source,s,{type:'image/png'})
  const image=await createImageBitmap(blob)
  const out=solid(image.width,image.height,'black').getContext('2d')
  out.drawImage(image,0,0)
  const saved=out.getImageData(Math.floor(u*image.width),Math.floor(v*image.height),1,1).data
  image.close()
  check(active.every((value,i)=>Math.abs(value-saved[i])<=1),'The rotated tiled PNG retains the adjustment')
  document.body.dataset.result='pass'
}catch(e){
  log.textContent+='ERROR '+e.message
  document.body.dataset.result='fail'
  throw e
}finally{r?.dispose()}
