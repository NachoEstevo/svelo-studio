import {detachMask} from './mask-links.js'

export const maxPoints=6

export function newPoint(rgb,skin=false) {
  return {
    rgb,skin,enabled:true,mask:-1,amount:100,
    hue:0,chroma:0,lightness:0,uniformHue:skin?45:0,uniformChroma:skin?24:0,uniformLight:0,
    hueRange:skin?30:40,chromaRange:skin?25:45,lightRange:skin?32:45,softness:62,
  }
}

// OKLab D65. Coefficients from https://bottosson.github.io/posts/oklab/
export function oklch(rgb,space) {
  let [r,g,b]=rgb.map(v=>v<=10?v/3294.6:((v/255+.055)/1.055)**2.4)
  if(space==='display-p3'){
    const red=1.224940176*r-.224940176*g
    const green=-.042056955*r+1.042056955*g
    b=-.019637555*r-.078636046*g+1.098273600*b
    r=red;g=green
  }
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b)
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b)
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b)
  const L=.2104542553*l+.793617785*m-.0040720468*s
  const a=1.9779984951*l-2.428592205*m+.4505937099*s
  const z=.0259040371*l+.7827717662*m-.808675766*s
  const C=Math.hypot(a,z)
  return [L,C,C<1e-6?0:Math.atan2(z,a)]
}

export function dropMask(settings,index) {
  const hidden=detachMask(settings.masks,index)
  settings.masks.splice(index,1)
  if(settings.sky?.mask===index)settings.sky=null
  else if(settings.sky?.mask>index)settings.sky.mask--
  // Deleting a mask must never broaden a local adjustment to the whole photo.
  for(const p of settings.points||[]) {
    if(p.mask===index) {p.enabled=false;p.mask=-1}
    else if(p.mask>index) p.mask--
  }
  return hidden
}
