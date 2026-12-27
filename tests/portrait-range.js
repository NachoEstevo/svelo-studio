// Fixed 80 px landmarks. The coordinates are upper left corners in the
// upright RAW, before any crop. They are probes, not full face annotations.
import {autoRawDetail} from '../lib/raw-detail.js'
import {newPoint,oklch} from '../lib/points.js'
import {newMask} from '../lib/geo.js'
import {full} from '../lib/settings.js'
import {portraitSize as size,skinMetrics} from './detail-crops.js'

export const portraits=[
  {name:'sony_a7s_iii_04.arw',ev:1,cheek:[1552,920],forehead:[1660,715],hair:[1490,475],control:[2390,465]},
  {name:'sony_a7s_iii_11.arw',ev:2,cheek:[2410,1090],forehead:[2140,1150],hair:[2260,1290],control:[3456,1472]},
  {name:'fujifilm_x_t4_40.raf',ev:0,cheek:[1424,1192],forehead:[1652,960],hair:[1464,472],control:[500,1360]},
  {name:'20191201_NIK1145.nef',ev:0,cheek:[2275,2120],forehead:[2650,1600],eye:[2460,1840],control:[4410,1200]},
  {name:'XH1F4774.RAF',ev:0,cheek:[2040,995],forehead:[2080,744],eye:[2008,914],control:[2470,3670]},
  {name:'TZ5_1506.NEF',ev:1,cheek:[2548,2274],cheek2:[2610,2288],hair:[2688,2020],control:[765,2104],person:[1370,1840]},
]

function differences(before,after) {
  let n=0,square=0,max=0,clip=0
  for(let i=0;i<before.length;i+=4){
    let peak=0,added=false
    for(let j=i;j<i+3;j++){
      const diff=Math.abs(after[j]-before[j])
      peak=Math.max(peak,diff)
      if(diff&&(!after[j]||after[j]===255))added=true
      square+=diff*diff
    }
    if(peak)n++
    if(added)clip++
    max=Math.max(max,peak)
  }
  return {changed:n/(size*size),rms:Math.sqrt(square/(3*size*size)),max,clip}
}

// Run in a browser with a renderer bound to image.sceneProxy and the full
// image for native zoom. The camera files never leave the browser.
export function measurePortrait(renderer,canvas,image,entry,{signalDetail}={}) {
  const {naturalWidth:w,naturalHeight:h}=image
  const gl=canvas.getContext('webgl2')
  renderer.display.set('srgb')
  const {name,ev,...landmarks}=entry
  const auto={...autoRawDetail(renderer.engine,image),sharpen:0,exposure:ev}
  if(signalDetail!==undefined)auto.signalDetail=signalDetail
  const [x,y]=entry.cheek
  const mask={...newMask('radial',full()),x:(x+40)/w,y:(y+40)/h,dx:140/w,dy:140/h,feather:40}
  function draw([x,y],settings) {
    const viewport={x:x/w,y:y/h,w:size/w,h:size/h}
    const region=renderer.draw(settings,{viewport})
    if(!region&&canvas.width!==w)throw Error('Native zoom unavailable')
    const data=new Uint8Array(size*size*4)
    gl.readPixels(x-Math.round((region?.x||0)*w),
      canvas.height-y+Math.round((region?.y||0)*h)-size,size,size,gl.RGBA,gl.UNSIGNED_BYTE,data)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Could not read patch')
    return data
  }
  draw(entry.cheek,auto)
  const rgb=renderer.sampleBase((x+40.5)/w,(y+40.5)/h)
  const space='display-p3'
  if(!rgb||oklch(rgb,space)[1]<.004)throw Error('Pick a colored midtone')
  const point={...newPoint(rgb,true),space}
  const guided={...point,recoverTexture:true}
  const results={}
  for(const [label,at] of Object.entries(landmarks)){
    const groups=skinMetrics(draw(at,{exposure:ev}),size).gradients
    const base=draw(at,auto)
    const color=draw(at,{...auto,points:[point]})
    const texture=draw(at,{...auto,points:[{...guided,uniformHue:0,uniformChroma:0}]})
    const local=draw(at,{...auto,masks:[mask],points:[{...guided,mask:0}]})
    const before=skinMetrics(base,size,groups),after=skinMetrics(texture,size,groups)
    results[label]={counts:before.counts,before:before.values,after:after.values,
      color:differences(base,color),texture:differences(base,texture),limited:differences(base,local)}
  }
  return {name,iso:image.rawInfo.iso,ev,rgb,results}
}
