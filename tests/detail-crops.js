import {autoRawDetail} from '../lib/raw-detail.js'

const size=192

// Remove each block's DC component. Real photos contain texture, too,
// so report variation in display levels without claiming a clean reference.
function variation(bytes) {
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

export function comparePatch(renderer,canvas,image,patch,output,log) {
  const {naturalWidth:w,naturalHeight:h}=image
  const [x,y]=patch.split(',').map(Number)
  if(!/^\d+,\d+$/.test(patch)||x+size>w||y+size>h)throw Error('Choose a 192 px patch within this RAW.')
  const auto=autoRawDetail(renderer.engine,image)
  const gl=canvas.getContext('webgl2')
  renderer.display.set('srgb')
  const viewport={x:x/w,y:y/h,w:size/w,h:size/h}
  log(image.rawInfo.model+' · '+image.rawInfo.iso+' · '+size+' px crop at '+patch)
  log('Auto · Luminance '+auto.denoise+' · Color '+auto.colorNoise+' · Multiscale '+auto.noiseScale)
  log('Brightness and color variation in 16 × 16 blocks, in sRGB display levels.')
  log('Texture also contributes. Compare in a smooth region and again near detail.')
  let baseline
  for(const [name,settings] of [
    ['Detail off',{}],['Auto without multiscale or skin',{...auto,noiseScale:0,protectSkin:false}],['Auto',auto]
  ]){
    const region=renderer.draw(settings,{viewport})
    if(!region&&canvas.width!==w)throw Error('Native zoom is unavailable.')
    const left=x-Math.round((region?.x||0)*w)
    const top=y-Math.round((region?.y||0)*h)
    const data=new Uint8Array(size*size*4)
    gl.readPixels(left,canvas.height-top-size,size,size,gl.RGBA,gl.UNSIGNED_BYTE,data)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Could not read the native patch.')
    const values=variation(data)
    const changes=baseline?values.map((v,i)=>baseline[i]?((v/baseline[i]-1)*100).toFixed(1)+'%':'—'):[]
    baseline??=values
    const figure=document.createElement('figure')
    const crop=document.createElement('canvas')
    crop.width=crop.height=size
    crop.getContext('2d').drawImage(canvas,left,top,size,size,0,0,size,size)
    const caption=document.createElement('figcaption')
    caption.textContent=name
    figure.append(crop,caption)
    output.append(figure)
    log(name+' · '+values.map(v=>v.toFixed(3)).join(' / ')+(changes.length?' · '+changes.join(' / '):''))
  }
  canvas.hidden=true
}
