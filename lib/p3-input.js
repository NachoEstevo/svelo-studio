import {crc32} from './crc32.js'

// ICC matrix colorants are D50 adapted. Both the embedded Display P3 v4
// profile and Apple's Display P3 use these primaries and the sRGB transfer.
const xyz = [[.51512,.24120,-.00105],[.29198,.69225,.04189],[.15710,.06657,.78407]]
const limit = 512 * 1024
const more = Symbol('incomplete metadata')
const text = (bytes,at,n=4) => String.fromCharCode(...bytes.subarray(at,at+n))

function transfer(bytes,v,offset,size) {
  if (size < 12) return false
  const type = text(bytes,offset)
  if (type === 'para') {
    const fn = v.getUint16(offset+8)
    if (![3,4].includes(fn) || size < (fn===3 ? 32 : 40)) return false
    const values = [2.4,1/1.055,.055/1.055,1/12.92,.04045]
    if (fn===4) values.push(0,0)
    return values.every((x,i)=>Math.abs(v.getInt32(offset+12+4*i)/65536-x)<.001)
  }
  const count = v.getUint32(offset+8)
  if (type!=='curv' || count<16 || size<12+count*2) return false
  return [0,.025,.1,.25,.5,.75,1].every(value=>{
    const i=Math.round(value*(count-1)), x=i/(count-1)
    const y=x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4
    return Math.abs(v.getUint16(offset+12+2*i)/65535-y)<.0015
  })
}

function profile(bytes) {
  if (bytes.length<132 || bytes.length>limit || text(bytes,36)!=='acsp' ||
      text(bytes,16,8)!=='RGB XYZ ') return false
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const length=v.getUint32(0), count=v.getUint32(128)
  if (length>bytes.length || count>1024 || length<132+12*count) return false
  const tags=new Map()
  for(let i=132;i<132+count*12;i+=12) {
    const offset=v.getUint32(i+4), size=v.getUint32(i+8)
    if (offset<132+12*count || offset+size>length) return false
    tags.set(text(bytes,i),[offset,size])
  }
  return ['r','g','b'].every((channel,i)=>{
    const [offset,size]=tags.get(channel+'XYZ') || []
    const curve=tags.get(channel+'TRC')
    return size>=20 && text(bytes,offset)==='XYZ ' && curve &&
      xyz[i].every((x,j)=>Math.abs(v.getInt32(offset+8+4*j)/65536-x)<.0015) &&
      transfer(bytes,v,...curve)
  })
}

async function pngProfile(bytes) {
  const name=bytes.indexOf(0)
  if (name<1 || name>79 || bytes[name+1]!==0) return false
  let position=name+2, length=0
  // Keep compressed input chunks small so an oversized profile can be
  // cancelled before the entire stream expands in a browser task.
  const stream=new ReadableStream({pull(controller){
    if (position>=bytes.length) return controller.close()
    controller.enqueue(bytes.subarray(position,position+1024))
    position+=1024
  }}).pipeThrough(new DecompressionStream('deflate'))
  const chunks=[], reader=stream.getReader()
  while(true) {
    const {done,value}=await reader.read()
    if (done) return profile(new Uint8Array(await new Blob(chunks).arrayBuffer()))
    length+=value.length
    if (length>limit) { await reader.cancel(); return false }
    chunks.push(value)
  }
}

function png(bytes,v) {
  let icc
  for(let i=8;i+8<=bytes.length;) {
    const type=text(bytes,i+4), end=i+8+v.getUint32(i)
    if (type==='IDAT' || type==='IEND') return icc ? pngProfile(icc) : false
    if (end+4>bytes.length) return more
    if (type==='cICP' || type==='iCCP') {
      if (crc32(bytes.subarray(i+4,end))!==v.getUint32(end)) return false
      // https://www.w3.org/TR/png-3/#cICP gives cICP priority over iCCP.
      // Require P3 D65 with the sRGB transfer, RGB components and full range.
      if (type==='cICP') return end===i+12 && v.getUint32(i+8)===0x0c0d0001
      icc=bytes.subarray(i+8,end)
    }
    i=end+4
  }
  return more
}

function jpeg(bytes,v) {
  const parts=[]
  let count=0, received=0
  for(let i=2;i+4<=bytes.length && bytes[i]===255;) {
    const marker=bytes[i+1], start=i+4, end=i+2+v.getUint16(i+2)
    if (marker===255) { i++; continue }
    if (marker===0xda || marker===0xd9 || end<start) return false
    if (end>bytes.length) return more
    if (marker===0xe2 && end-start>14 && text(bytes,start,12)==='ICC_PROFILE\0') {
      const sequence=bytes[start+12], total=bytes[start+13]
      if (!sequence || sequence>total || parts[sequence-1] || count && total!==count) return false
      count=total
      parts[sequence-1]=bytes.subarray(start+14,end)
      if (++received===count) return new Blob(parts).arrayBuffer().then(b=>profile(new Uint8Array(b)))
    }
    i=end
  }
  return more
}

function webp(bytes,v) {
  for(let i=12;i+8<=bytes.length;) {
    const type=text(bytes,i), n=v.getUint32(i+4,true), end=i+8+n
    if (end>8+v.getUint32(4,true) || type==='VP8 ' || type==='VP8L' || type==='ANMF') return false
    if (end>bytes.length) return more
    if (type==='ICCP') return profile(bytes.subarray(i+8,end))
    i=end+n%2
  }
  return more
}

export async function hasP3Profile(blob) {
  try {
    for(const size of [16384,limit]) {
      const bytes=new Uint8Array(await blob.slice(0,size).arrayBuffer())
      const v=new DataView(bytes.buffer)
      let scan
      if (text(bytes,0,8)==='\x89PNG\r\n\x1a\n') scan=png
      else if (bytes[0]===255 && bytes[1]===216) scan=jpeg
      else if (text(bytes,0)==='RIFF' && text(bytes,8)==='WEBP') scan=webp
      else return false
      const result=await scan(bytes,v)
      if (result!==more) return result
      if (bytes.length>=blob.size) return false
    }
  } catch { /* Unsupported or malformed metadata leaves the default path intact. */ }
  return false
}
