import {fileSize} from '../sky.js'
import {check} from './document-layer.js'

const invalid='This image has an invalid header or unsupported dimensions.'
const supported=['image/jpeg','image/png','image/webp','image/avif']

function size(width,height) {
  check(width>0&&height>0&&width<=65535&&height<=65535&&width*height<=100000000,invalid)
  return {width,height}
}

// AVIF can store more than one spatial extent, including a thumbnail and
// tile grid. Bind ispe to the primary image via its property associations.
function avifSize(bytes,tag) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u32=offset=>view.getUint32(offset)
  function boxes(start,end) {
    const result=[]
    while(start+8<=end){
      let length=u32(start),header=8
      if(length===1){
        if(start+16>end)break
        length=Number(view.getBigUint64(start+8))
        header=16
      }
      if(!length||start+length>end)break
      check(length>=header&&result.length<8192,invalid)
      result.push({tag:tag(start+4),start:start+header,end:start+length})
      start+=length
    }
    return result
  }
  function child(parent,name,skip=0){
    const box=boxes(parent.start+skip,parent.end).find(box=>box.tag===name)
    check(box,invalid)
    return box
  }
  const meta=child({start:0,end:bytes.length},'meta')
  const primary=child(meta,'pitm',4).start
  const id=bytes[primary]?u32(primary+4):view.getUint16(primary+4)
  const properties=child(meta,'iprp',4)
  const container=child(properties,'ipco')
  const extents=boxes(container.start,container.end).map(box=>{
    if(box.tag==='ispe')return size(u32(box.start+4),u32(box.start+8))
  })
  const association=child(properties,'ipma')
  const wideId=bytes[association.start],wideIndex=u32(association.start)&1
  const count=u32(association.start+4)
  let pos=association.start+8
  for(let i=0;i<count&&pos<association.end;i++){
    const item=wideId?u32(pos):view.getUint16(pos)
    pos+=wideId?4:2
    const entries=bytes[pos++]
    for(let j=0;j<entries;j++){
      const index=wideIndex?view.getUint16(pos)&32767:bytes[pos]&127
      if(item===id&&extents[index-1])return extents[index-1]
      pos+=wideIndex?2:1
    }
  }
  throw Error(invalid)
}

export function checkImage(bytes,type) {
  const tag=pos=>String.fromCharCode(...bytes.subarray(pos,pos+4))
  check(bytes.length>=30&&supported.includes(type),invalid)
  if(type==='image/avif'){
    check(tag(4)==='ftyp'&&['avif','avis','mif1','msf1'].includes(tag(8)),invalid)
    try{return avifSize(bytes,tag)}
    catch{throw Error(invalid)}
  }
  if(type==='image/webp')check(tag(0)==='RIFF'&&tag(8)==='WEBP',invalid)
  if(type==='image/png')check(tag(0)==='\x89PNG'&&tag(12)==='IHDR',invalid)
  if(type==='image/jpeg')check(bytes[0]===255&&bytes[1]===216,invalid)
  const dimensions=fileSize(bytes)
  check(dimensions,invalid)
  return size(...dimensions)
}

// Encoded dimensions only. The renderer applies EXIF orientation, so it may
// legitimately report the transposed size for a portrait.
const dimensions=new WeakMap()
export async function assetSize(blob) {
  check(blob instanceof Blob&&blob.size>0&&blob.size<=256*1024*1024,
    'Choose an image up to 256 MiB.')
  if(dimensions.has(blob))return dimensions.get(blob)
  // A large ICC profile may precede the first JPEG frame.
  for(const limit of [65536,8*1024*1024]){
    const bytes=await blob.slice(0,limit).arrayBuffer()
    try{
      const result=Object.freeze(checkImage(new Uint8Array(bytes),blob.type))
      dimensions.set(blob,result)
      return result
    }catch(error){
      if(limit>=blob.size||limit>65536||!['image/jpeg','image/avif'].includes(blob.type))throw error
    }finally{bytes.transfer?.(0)}
  }
}
