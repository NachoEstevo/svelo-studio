import {srgb} from '../../assets/profiles/srgb.js'

// PSD v1, uncompressed planar 8-bit RGB plus transparency. Use small
// big-endian headers and Blob parts so pixels never need a file-sized copy.
const short=n=>Uint8Array.of(n>>>8,n)
const long=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n)
const raw=short(0)
const modes={
  'source-over':'norm',multiply:'mul ',screen:'scrn',overlay:'over',darken:'dark',lighten:'lite',
  'color-dodge':'div ','color-burn':'idiv','hard-light':'hLit','soft-light':'sLit',
  difference:'diff',exclusion:'smud',hue:'hue ',saturation:'sat ',color:'colr',luminosity:'lum '
}

function names(name){
  const ascii=name.replace(/[^ -~]/gu,'?').slice(0,255)
  const legacy=new Uint8Array((ascii.length+4)&~3)
  legacy[0]=ascii.length
  for(let i=0;i<ascii.length;i++)legacy[i+1]=ascii.charCodeAt(i)
  const unicode=new Uint8Array((name.length*2+3)&~3)
  const view=new DataView(unicode.buffer)
  for(let i=0;i<name.length;i++)view.setUint16(i*2,name.charCodeAt(i))
  return new Blob([long(0),long(0),legacy,'8BIMluni',long(4+unicode.length),long(name.length),unicode])
}

function record({name,blend,opacity,left,top,width,height}){
  const extra=names(name)
  const size=width*height
  const length=long(size+2+(size&1))
  return new Blob([long(top),long(left),long(top+height),long(left+width),short(4),
    short(0),length,short(1),length,short(2),length,short(-1),length,
    '8BIM',modes[blend],Uint8Array.of(Math.round(opacity*255),0,0,0),long(extra.size),extra])
}

export function writePsd(width,height,layers,merged){
  // A negative count marks the fourth merged channel as transparency.
  const info=new Blob([short(-layers.length),...layers.map(record),
    ...layers.flatMap(layer=>layer.channels.flatMap(plane=>[raw,plane,new Uint8Array(plane.size&1)]))])
  const header=['8BPS',short(1),new Uint8Array(6),short(4),long(height),long(width),short(8),short(3)]
  // Resource 1039 contains the ICC profile. Its empty Pascal name takes
  // two bytes including padding. The bundled ICC data is already even.
  const profile=new Blob(['8BIM',short(1039),short(0),long(srgb.length),srgb])
  return new Blob([...header,long(0),long(profile.size),profile,long(info.size+8),long(info.size),info,long(0),raw,...merged],
    {type:'image/vnd.adobe.photoshop'})
}
