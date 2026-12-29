// sRGB and Display P3 share a transfer function. Decode on lookup so that
// the original 8/16-bit rasters need no second, floating-point allocation.
const decode=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4
const encode=x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055
const clamp=x=>Math.min(1,Math.max(0,x))
export const linear=Float64Array.from({length:65536},(_,i)=>decode(i/65535))

// Linear D65 transforms from engine/src/scene.blood. Leave excursions intact
// through filtering and compositing; clamp only at bounded effects and output.
export function convert(pixel,space){
  const r=pixel[0],g=pixel[1],b=pixel[2]
  if(space==='display-p3'){
    pixel[0]=.822461969*r+.177538031*g
    pixel[1]=.033194199*r+.966805801*g
    pixel[2]=.017082631*r+.072397441*g+.910519929*b
  }else{
    pixel[0]=1.224940176*r-.224940176*g
    pixel[1]=-.042056955*r+1.042056955*g
    pixel[2]=-.019637555*r-.078636046*g+1.098273600*b
  }
}

// Match the controls in effects.js in encoded RGB. Return to linear light
// before applying a mask, blending, or interpolating an adjustment.
export function grade(pixel,layer){
  const contrast=1+layer.contrast/100,gain=(1+layer.brightness/100)*contrast
  const bias=.5*(1-contrast),saturation=1+layer.saturation/100
  const r=encode(pixel[0])*gain+bias,g=encode(pixel[1])*gain+bias,b=encode(pixel[2])*gain+bias
  const gray=(.2126*r+.7152*g+.0722*b)*(1-saturation)
  pixel[0]=decode(clamp(gray+r*saturation))
  pixel[1]=decode(clamp(gray+g*saturation))
  pixel[2]=decode(clamp(gray+b*saturation))
}

function blend(mode,b,s){
  b=clamp(b)
  s=clamp(s)
  switch(mode){
    case 'multiply':return b*s
    case 'screen':return b+s-b*s
    case 'overlay':return b<=.5?2*b*s:1-2*(1-b)*(1-s)
    case 'darken':return Math.min(b,s)
    case 'lighten':return Math.max(b,s)
    case 'color-dodge':return !b?0:s===1?1:Math.min(1,b/(1-s))
    case 'color-burn':return b===1?1:!s?0:1-Math.min(1,(1-b)/s)
    case 'hard-light':return s<=.5?2*b*s:1-2*(1-b)*(1-s)
    case 'soft-light':{
      const d=b<=.25?((16*b-12)*b+4)*b:Math.sqrt(b)
      return s<=.5?b-(1-2*s)*b*(1-b):b+(2*s-1)*(d-b)
    }
    case 'difference':return Math.abs(b-s)
    case 'exclusion':return b+s-2*b*s
    default:throw Error('Unsupported 16-bit blend mode.')
  }
}

// W3C non-separable modes in linear RGB. SetSat rescales channel differences,
// SetLum recenters them, and ClipColor limits the scale around the new luma.
const rgb=new Float64Array(3)
function blendRGB(mode,dest,i,src,j){
  const br=clamp(dest[i]),bg=clamp(dest[i+1]),bb=clamp(dest[i+2])
  const sr=clamp(src[j]),sg=clamp(src[j+1]),sb=clamp(src[j+2])
  const baseLum=.3*br+.59*bg+.11*bb,srcLum=.3*sr+.59*sg+.11*sb
  const fromSrc=mode==='hue'||mode==='color'
  const r=fromSrc?sr:br,g=fromSrc?sg:bg,b=fromSrc?sb:bb
  const lum=fromSrc?srcLum:baseLum,target=mode==='luminosity'?srcLum:baseLum
  const lo=Math.min(r,g,b),hi=Math.max(r,g,b)
  let scale=1
  if(hi===lo)scale=0
  else if(mode==='hue')scale=(Math.max(br,bg,bb)-Math.min(br,bg,bb))/(hi-lo)
  else if(mode==='saturation')scale=(Math.max(sr,sg,sb)-Math.min(sr,sg,sb))/(hi-lo)
  if((lum-lo)*scale>target)scale=target/(lum-lo)
  if((hi-lum)*scale>1-target)scale=(1-target)/(hi-lum)
  rgb[0]=target+(r-lum)*scale
  rgb[1]=target+(g-lum)*scale
  rgb[2]=target+(b-lum)*scale
  return rgb
}

// Straight RGB in the band preserves very small alpha values. Only the
// intersection uses the blend function. The rest is ordinary source-over.
export function over(dest,i,src,j,layer,atop=false){
  const a=src[j+3]*(layer.opacity??1),b=dest[i+3]
  if(!a||atop&&!b)return
  const alpha=atop?b:a+b*(1-a)
  const weight=atop?a:a/alpha
  const mode=layer.blend
  const joint=b&&(mode==='hue'||mode==='saturation'||mode==='color'||mode==='luminosity')
    ?blendRGB(mode,dest,i,src,j):null
  for(let k=0;k<3;k++){
    const base=dest[i+k],color=src[j+k]
    let mixed=color
    if(b&&mode&&mode!=='source-over'){
      const intersection=joint?joint[k]:blend(mode,base,color)
      mixed=atop?intersection:color+b*(intersection-color)
    }
    dest[i+k]=base+weight*(mixed-base)
  }
  dest[i+3]=alpha
}

export function encodeBand(pixels){
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]=encode(pixels[i])
    pixels[i+1]=encode(pixels[i+1])
    pixels[i+2]=encode(pixels[i+2])
  }
}
