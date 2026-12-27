import {compressedP3} from '../assets/profiles/p3.js'
import {srgb} from '../assets/profiles/srgb.js'
import {inflate} from './raster-core.js'

async function outputProfile(space) {
  if (space==='srgb') return srgb
  const bytes=new Uint8Array(480)
  let offset=0
  await inflate([compressedP3],bytes.length,part=>{bytes.set(part,offset);offset+=part.length})
  if (offset!==bytes.length) throw Error('Invalid Display P3 output profile.')
  return bytes
}

const ASCII=2, SHORT=3, LONG=4, RATIONAL=5, UNDEFINED=7
const align=n=>Math.ceil(n/4)*4

// Classic little-endian TIFF. Strips are contiguous, independent of the
// dimensions of the GPU tiles that supplied the scanlines.
function header(width,height,samples,ppi,profile) {
  const stride=width*samples*2
  const rows=Math.min(height,Math.max(1,Math.floor(1048576/stride)))
  const count=Math.ceil(height/rows)
  const offsets=new Uint32Array(count)
  const sizes=Array.from({length:count},(_,i)=>stride*Math.min(rows,height-i*rows))
  const density=[Math.max(1,Math.round(ppi*1000)),1000]
  const fields=[
    [256,LONG,[width]],[257,LONG,[height]],[258,SHORT,Array(samples).fill(16)],
    [259,SHORT,[1]],[262,SHORT,[2]],[273,LONG,offsets],[274,SHORT,[1]],
    [277,SHORT,[samples]],[278,LONG,[rows]],[279,LONG,sizes],
    [282,RATIONAL,density],[283,RATIONAL,density],[284,SHORT,[1]],[296,SHORT,[2]],
    [305,ASCII,new TextEncoder().encode('Svelo\0')],
  ]
  if (samples===4) fields.push([338,SHORT,[2]]) // Unassociated alpha.
  fields.push([339,SHORT,Array(samples).fill(1)],[34675,UNDEFINED,profile])

  let length=align(8+2+fields.length*12+4)
  const entries=fields.map(([tag,type,values])=>{
    const step=type===SHORT?2:type===LONG||type===RATIONAL?4:1
    const size=step*values.length
    const offset=size>4?length:0
    if (offset) length+=align(size)
    return {tag,type,values,offset}
  })
  if (length+stride*height>0xffffffff) throw Error('This export exceeds the classic TIFF limit.')
  for (let i=0;i<count;i++) offsets[i]=length+i*stride*rows

  const bytes=new Uint8Array(length), view=new DataView(bytes.buffer)
  const u16=(i,n)=>view.setUint16(i,n,true), u32=(i,n)=>view.setUint32(i,n,true)
  u16(0,0x4949)
  u16(2,42)
  u32(4,8)
  u16(8,entries.length)
  entries.forEach(({tag,type,values,offset},i)=>{
    const pos=10+i*12
    u16(pos,tag)
    u16(pos+2,type)
    u32(pos+4,type===RATIONAL?1:values.length)
    if (offset) u32(pos+8,offset)
    const base=offset||pos+8
    if (type===SHORT) values.forEach((n,j)=>u16(base+j*2,n))
    else if (type===LONG||type===RATIONAL) values.forEach((n,j)=>u32(base+j*4,n))
    else bytes.set(values,base)
  })
  return bytes
}

export function createTiff16(width,height,colorSpace='srgb',{ppi=0,alpha=false}={}) {
  if (!['srgb','display-p3'].includes(colorSpace)) throw RangeError('Unsupported TIFF color space.')
  if (!Number.isFinite(ppi)||ppi<0||ppi>65535) throw RangeError('Invalid print resolution.')
  const samples=alpha?4:3
  if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=0xffffffff)||width*height*samples*2>=0xffffffff)
    throw RangeError('Invalid dimensions or export too large for classic TIFF.')
  const parts=[]
  let nextX=0,nextY=0,band,done=false
  const stride=width*samples*2

  function write({x,y,w,h},pixels) {
    if (done||x!==nextX||y!==nextY||!Number.isInteger(w)||!Number.isInteger(h)||
        w<1||h<1||x+w>width||y+h>height||band&&band.length!==h*stride)
      throw Error('TIFF tiles must cover complete rows in order.')
    const floating=pixels instanceof Float32Array
    if ((!floating&&!(pixels instanceof Uint16Array))||pixels.length!==w*h*4)
      throw Error('Expected a full RGBA16 or RGBA float tile.')
    if (!band) band=new Uint8Array(h*stride)
    let i=0
    for (let row=0;row<h;row++) {
      let at=row*stride+x*samples*2
      for (let col=0;col<w;col++,i+=4) {
        if (!alpha&&pixels[i+3]<(floating ? 1-.5/65535 : 65535))
          throw Error('Transparent samples require an RGBA TIFF.')
        for (let c=0;c<samples;c++) {
          const value=pixels[i+c]
          if (floating&&!Number.isFinite(value)) throw Error('Invalid floating-point sample.')
          const n=floating?Math.round(Math.max(0,Math.min(1,value))*65535):value
          band[at++]=n
          band[at++]=n>>>8
        }
      }
    }
    nextX+=w
    if (nextX===width) {
      parts.push(new Blob([band]))
      band=null
      nextX=0
      nextY+=h
    }
  }
  async function finish() {
    if (done||nextX||nextY!==height) throw Error('Incomplete or closed TIFF export.')
    done=true
    const profile=await outputProfile(colorSpace)
    return new Blob([header(width,height,samples,ppi||300,profile),...parts],{type:'image/tiff'})
  }
  function abort() {
    done=true
    parts.length=0
    band=null
  }
  return {write,finish,abort}
}
