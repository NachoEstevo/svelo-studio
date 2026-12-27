import {iccSpace} from './p3-input.js'
import {rasterSurface} from './raster-core.js'
import {tiffRows} from './tiff-compression.js'

function invalid() { throw Error('Invalid TIFF header or directory.') }

// Resolve only fields used for decoding. Metadata can contain arbitrary
// offsets and lengths, so validate the count and the slice before reading.
function directory(bytes) {
  if (bytes.length<8) invalid()
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const little=view.getUint16(0)===0x4949
  if (!little&&view.getUint16(0)!==0x4d4d) invalid()
  const u16=i=>view.getUint16(i,little), u32=i=>view.getUint32(i,little)
  if (u16(2)!==42) throw Error('Use classic TIFF. BigTIFF is unsupported.')
  const start=u32(4)
  if (start<8||start+2>bytes.length) invalid()
  const count=u16(start), end=start+2+count*12
  if (end+4>bytes.length) invalid()
  const tags=new Map()
  for (let i=start+2;i<end;i+=12) {
    const tag=u16(i)
    if (tags.has(tag)) invalid()
    tags.set(tag,i)
  }
  function values(tag,expected,profile=false) {
    const i=tags.get(tag)
    if (!i) invalid()
    const type=u16(i+2), count=u32(i+4)
    if (profile?type!==7||count>524288:![3,4].includes(type)||count!==expected) invalid()
    const size=type===7?1:type===3?2:4
    const length=size*count, offset=length>4?u32(i+8):i+8
    if (offset+length>bytes.length) invalid()
    if (profile) return bytes.subarray(offset,offset+length)
    const read=size===2?u16:u32
    return Array.from({length:count},(_,n)=>read(offset+n*size))
  }
  const field=(tag,fallback)=>!tags.has(tag)&&fallback!==undefined?fallback:values(tag,1)[0]
  return {tags,little,next:u32(end),field,values}
}

export function tiffOrientation(bytes) {
  return directory(bytes).field(274,1)
}

function colorInfo({tags,values}) {
  if (tags.has(34675)) {
    const colorSpace=iccSpace(values(34675,0,true))
    if (!colorSpace) throw Error('Unsupported TIFF profile. Convert to sRGB or Display P3 before importing.')
    return {colorSpace,assumed:false}
  }
  // TIFF colorimetry tags describe more than an untagged RGB file does.
  if ([301,318,319,532].some(tag=>tags.has(tag))) throw Error('Embed an sRGB or Display P3 ICC profile in this TIFF.')
  return {colorSpace:'srgb',assumed:true}
}

export async function decodeTiff16(bytes) {
  const dir=directory(bytes)
  const {tags,little,field,values}=dir
  if (dir.next||tags.has(330)||tags.has(50706)||field(254,0)!==0)
    throw Error('Use one full-resolution TIFF image. For camera originals, import the RAW file.')
  const width=field(256),height=field(257),samples=field(277)
  if (field(262)!==2||![3,4].includes(samples)||values(258,samples).some(n=>n!==16)||
      tags.has(339)&&values(339,samples).some(n=>n!==1))
    throw Error('Use a TIFF with 16-bit unsigned RGB samples.')
  if (samples===4?field(338,0)!==2:tags.has(338)) throw Error('Use an RGB TIFF or RGBA with unassociated alpha.')
  const planar=field(284,1), compression=field(259,1), predictor=field(317,1)
  if (![1,2].includes(planar)||![1,2].includes(predictor)||field(266,1)!==1)
    throw Error('Unsupported TIFF sample layout or predictor.')
  if (![1,5,8,32946,32773].includes(compression))
    throw Error('Use uncompressed, LZW, Deflate or PackBits TIFF.')
  const color=colorInfo(dir)
  const tiled=tags.has(324)
  const tw=tiled?field(322):width, th=tiled?field(323):Math.min(field(278,height),height)
  if (!tw||!th||tw>65535||th>65535||tw*th>64_000_000) invalid()
  const across=Math.ceil(width/tw), blocks=across*Math.ceil(height/th)
  const planes=planar===2?samples:1, channels=samples/planes, count=blocks*planes
  if (!count||count>262144) throw Error('Unsupported TIFF strip or tile count.')
  // Include right and bottom padding when bounding tiled decompression.
  if (tiled&&blocks*tw*th>128_000_000) throw Error('This TIFF has too much tile padding.')
  const offsets=values(tiled?324:273,count), sizes=values(tiled?325:279,count)
  if (sizes.reduce((sum,n)=>sum+n,0)>512*1024*1024) invalid()
  for (let i=0;i<count;i++) {
    if (!sizes[i]||offsets[i]<8||offsets[i]+sizes[i]>bytes.length) invalid()
  }
  const {image,index,stepX}=rasterSurface(width,height,field(274,1))
  const {raw16}=image
  const delta=new Uint16Array(channels)
  for (let block=0;block<count;block++) {
    const plane=Math.floor(block/blocks)
    const x=block%across*tw,y=Math.floor(block%blocks/across)*th
    const rows=tiled?th:Math.min(th,height-y)
    const end=Math.min(tw,width-x)*channels*2
    const data=bytes.subarray(offsets[block],offsets[block]+sizes[block])
    await tiffRows(compression,data,tw*channels*2,rows,(row,r)=>{
      if (y+r>=height) return
      delta.fill(0)
      let at=index(x,y+r)
      for (let i=0;i<end;at+=stepX) {
        if (samples===3&&plane===0) raw16[at+3]=65535
        for (let c=0;c<channels;c++,i+=2) {
          const value=little?row[i]|row[i+1]<<8:row[i]<<8|row[i+1]
          delta[c]=predictor===2?value+delta[c]:value
          raw16[at+plane+c]=delta[c]
          if (plane+c===3&&delta[c]!==65535) image.hasAlpha=true
        }
      }
    })
  }
  return {...image,...color}
}
