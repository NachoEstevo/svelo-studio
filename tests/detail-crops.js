import {newPoint,oklch} from '../lib/points.js'
import {autoRawDetail} from '../lib/raw-detail.js'

export const portraitSize=80

// Remove each block's DC component. Real photos contain texture, too,
// so report variation in display levels without claiming a clean reference.
function variation(bytes,size) {
  let y2=0,c2=0
  for(let y=0;y<size;y+=16)for(let x=0;x<size;x+=16){
    let light=0,red=0,blue=0
    for(let j=y;j<y+16;j++)for(let k=x;k<x+16;k++){
      const i=(j*size+k)*4
      const l=(bytes[i]+2*bytes[i+1]+bytes[i+2])/4
      const r=bytes[i]-l,b=bytes[i+2]-l
      light+=l
      red+=r
      blue+=b
      y2+=l*l
      c2+=r*r+b*b
    }
    y2-=light*light/256
    c2-=(red*red+blue*blue)/256
  }
  return [Math.sqrt(y2)/size,Math.sqrt(.5*c2)/size]
}

// Hold the gradient classes fixed across the denoise renderings. A pixel
// must not move from an edge into the flat sample when it gets softer.
export function skinMetrics(bytes,size,reference) {
  const light=new Float32Array(size*size)
  const red=new Float32Array(light.length),blue=new Float32Array(light.length)
  for(let i=0;i<light.length;i++){
    const j=i*4
    light[i]=(bytes[j]+2*bytes[j+1]+bytes[j+2])/4
    red[i]=bytes[j]-light[i]
    blue[i]=bytes[j+2]-light[i]
  }
  function mean(data,i) {
    let sum=0
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)sum+=data[i+y*size+x]
    return sum/9
  }
  const gradients=reference??new Float64Array(light.length)
  let flatY=0,flatC=0,subtle=0,strong=0,flatN=0,subtleN=0,strongN=0
  for(let y=3;y<size-3;y++)for(let x=3;x<size-3;x++){
    const i=y*size+x
    const g=Math.hypot(mean(light,i-2)-mean(light,i+2),mean(light,i-2*size)-mean(light,i+2*size))
    if(!reference)gradients[i]=g
    const ref=gradients[i]
    if(ref<2){
      flatY+=(light[i]-mean(light,i))**2
      flatC+=.5*((red[i]-mean(red,i))**2+(blue[i]-mean(blue,i))**2)
      flatN++
    }else if(ref<8){
      subtle+=g
      subtleN++
    }else if(ref>=12){
      strong+=g
      strongN++
    }
  }
  const values=[Math.sqrt(flatY/flatN),Math.sqrt(flatC/flatN),subtle/subtleN,strong/strongN]
  return {gradients,counts:[flatN,subtleN,strongN],values:values.map(v=>Number.isFinite(v)?v.toFixed(4):'—')}
}

// Measure the Skin color adjustment separately, after noise reduction.
// Both captures are sRGB. Scene RAW point samples use Display P3.
function compareSkinColor(before,after,size,point,log) {
  function lab(rgb,space) {
    const [l,c,h]=oklch(rgb,space)
    return [l,c*Math.cos(h),c*Math.sin(h)]
  }
  const [,a,b]=lab(point.rgb,point.space)
  function read(bytes) {
    const light=new Float64Array(size*size)
    let distance=0
    for(let i=0;i<light.length;i++){
      const [l,u,v]=lab([...bytes.subarray(4*i,4*i+3)])
      light[i]=l
      distance+=Math.hypot(u-a,v-b)
    }
    return {light,distance}
  }
  const src=read(before),dst=read(after)
  const high=(l,i)=>l[i]-(l[i-1]+l[i+1]+l[i-size]+l[i+size]+
    l[i-size-1]+l[i-size+1]+l[i+size-1]+l[i+size+1])/8
  let sx=0,sy=0,xx=0,xy=0
  for(let row=1;row<size-1;row++)for(let col=1;col<size-1;col++){
    const i=row*size+col
    const x=high(src.light,i),y=high(dst.light,i)
    sx+=x
    sy+=y
    xx+=x*x
    xy+=x*y
  }
  const n=(size-2)**2
  const gain=(xy-sx*sy/n)/(xx-sx*sx/n)
  const error=src.light.reduce((s,l,i)=>s+(l-dst.light[i])**2,0)
  const pct=v=>Number.isFinite(v)?(v*100).toFixed(2)+'%':'—'
  log('Skin · center sample in Display P3 · RGB '+point.rgb.join(' '))
  log('Mean OKLab a,b distance change '+pct(dst.distance/src.distance-1)+
    ' · local L slope '+pct(gain)+' · RMS ΔL '+(Math.sqrt(error/src.light.length)).toFixed(6))
}

export function comparePatch(renderer,canvas,image,patch,output,log,{skin=false,ev=0}={}) {
  const size=skin?portraitSize:192
  const {naturalWidth:w,naturalHeight:h}=image
  const [x,y]=patch.split(',').map(Number)
  if(!/^\d+,\d+$/.test(patch)||x+size>w||y+size>h)throw Error('Choose a '+size+' px patch within this RAW.')
  if(skin&&(!Number.isFinite(ev)||Math.abs(ev)>5))throw Error('Choose an exposure between −5 and +5 EV.')
  const auto=autoRawDetail(renderer.engine,image)
  const gl=canvas.getContext('webgl2')
  renderer.display.set('srgb')
  const viewport={x:x/w,y:y/h,w:size/w,h:size/h}
  log(image.rawInfo.model+' · '+image.rawInfo.iso+' · '+size+' px crop at '+patch)
  log('Auto · Luminance '+auto.denoise+' · Color '+auto.colorNoise+' · Multiscale '+auto.noiseScale)
  const portrait={...auto,sharpen:0,exposure:ev}
  const refined={...portrait,protectSkin:true,skinRefine:true}
  const modes=skin?[
    ['Detail off',{exposure:ev}],
    ['Protection off',{...portrait,protectSkin:false}],
    ['Protect skin v6',{...portrait,protectSkin:true,skinRefine:false}],
    ['Protect skin v7',refined]
  ]:[
    ['Detail off',{}],['Auto without multiscale or skin',{...auto,noiseScale:0,protectSkin:false}],['Auto',auto]
  ]
  let notice=''
  if(skin){
    if(image.scene.whiteBalanceSource==='monochrome'||!auto.denoise)
      notice='Skin protection inactive. It needs a color RAW with luminance noise reduction.'
    log('All crops at '+ev+' EV · Sharpening off · 8-bit sRGB display levels')
    log('Flat Y / C show RMS variation around a 3 × 3 mean. Subtle / strong show mean gradients.')
    log('Texture and noise both contribute. Groups use the same pixels from the unfiltered crop.')
  }else{
    log('Brightness and color variation in 16 × 16 blocks, in sRGB display levels.')
    log('Texture also contributes. Compare in a smooth region and again near detail.')
  }
  function capture(name,settings) {
    const region=renderer.draw(settings,{viewport})
    if(!region&&canvas.width!==w)throw Error('Native zoom is unavailable.')
    const left=x-Math.round((region?.x||0)*w)
    const top=y-Math.round((region?.y||0)*h)
    const data=new Uint8Array(size*size*4)
    gl.readPixels(left,canvas.height-top-size,size,size,gl.RGBA,gl.UNSIGNED_BYTE,data)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Could not read the native patch.')
    const figure=document.createElement('figure')
    const crop=document.createElement('canvas')
    crop.width=crop.height=size
    crop.getContext('2d').drawImage(canvas,left,top,size,size,0,0,size,size)
    const caption=document.createElement('figcaption')
    caption.textContent=name
    figure.append(crop,caption)
    output.append(figure)
    return data
  }
  let baseline,latest
  for(const [name,settings] of modes){
    const data=capture(name,settings)
    if(skin){
      latest=data
      const {gradients,counts,values}=skinMetrics(data,size,baseline)
      if(!baseline){
        baseline=gradients
        log('Pixel counts · Flat (<2) '+counts[0]+' · Subtle (2 to <8) '+counts[1]+' · Strong (≥12) '+counts[2])
        log('Mode'.padEnd(18)+'Flat Y / Flat C / Subtle / Strong')
      }
      log(name.padEnd(18)+values.join(' / '))
    }else{
      const values=variation(data,size)
      const changes=baseline?values.map((v,i)=>baseline[i]?((v/baseline[i]-1)*100).toFixed(1)+'%':'—'):[]
      baseline??=values
      log(name+' · '+values.map(v=>v.toFixed(3)).join(' / ')+(changes.length?' · '+changes.join(' / '):''))
    }
  }
  if(skin){
    const center=size/2+.5
    const rgb=renderer.sampleBase((x+center)/w,(y+center)/h)
    const space='display-p3'
    if(rgb&&oklch(rgb,space)[1]>=.004){
      const point={...newPoint(rgb,true),space}
      const onlyTexture={...point,recoverTexture:true,uniformHue:0,uniformChroma:0}
      const detail=capture('Recover texture',{...refined,points:[onlyTexture]})
      log('Recover texture   '+skinMetrics(detail,size,baseline).values.join(' / '))
      const after=capture('v7 + Skin color',{...refined,points:[point]})
      compareSkinColor(latest,after,size,point,log)
    }else notice||='Center sample is too neutral for Point Color. Choose a different crop.'
  }
  canvas.hidden=true
  return notice
}
