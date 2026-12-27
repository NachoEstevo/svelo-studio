import {crc32} from './crc32.js'
import {pngProfileSpace} from './p3-input.js'
import {inflate,rasterSurface} from './raster-core.js'
import {tiffOrientation} from './tiff-input.js'

function invalid() {throw Error('Invalid 16-bit PNG data.')}

function chunks(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if (bytes.length<45||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a) invalid()
  const tags=new Map(), data=[]
  let ended=false
  for (let i=8;i+12<=bytes.length;) {
    const length=view.getUint32(i), start=i+8,end=start+length
    const name=String.fromCharCode(...bytes.subarray(i+4,start))
    if (end+4>bytes.length||!/^([A-Za-z]){4}$/.test(name)||!tags.size&&name!=='IHDR') invalid()
    if (crc32(bytes.subarray(i+4,end))!==view.getUint32(end)) throw Error('PNG checksum failed for '+name+'.')
    if (name==='IDAT') {
      if (ended||data.length>65535) invalid()
      data.push(bytes.subarray(start,end))
    } else {
      ended=!!data.length
      if (name==='IEND') {
        if (length||end+4!==bytes.length||!ended) invalid()
        return {tags,data}
      }
      if (name==='acTL') throw Error('Use a single-frame PNG.')
      if (['IHDR','PLTE','iCCP','sRGB','cICP','cHRM','gAMA','tRNS','eXIf'].includes(name)) {
        if (tags.has(name)||ended&&name!=='eXIf') invalid()
        tags.set(name,bytes.subarray(start,end))
      } else if (!(bytes[i+4]&32)) throw Error('Unknown critical PNG chunk.')
    }
    i=end+4
  }
  invalid()
}

async function colorInfo(tags) {
  const cicp=tags.get('cICP'),profile=tags.get('iCCP'),srgb=tags.get('sRGB')
  let colorSpace
  if (cicp) {
    if (cicp.length===4&&cicp[1]===13&&cicp[2]===0&&cicp[3]===1)
      colorSpace=({1:'srgb',12:'display-p3'})[cicp[0]]
  } else if (profile) {
    if (srgb) invalid()
    colorSpace=await pngProfileSpace(profile)
  } else if (srgb) {
    if (srgb.length!==1||srgb[0]>3) invalid()
    colorSpace='srgb'
  } else {
    const gamma=tags.get('gAMA'),chroma=tags.get('cHRM')
    const value=(bytes,i=0)=>new DataView(bytes.buffer,bytes.byteOffset).getUint32(4*i)
    const standard=[31270,32900,64000,33000,30000,60000,15000,6000]
    if ((!gamma||gamma.length===4&&value(gamma)===45455)&&
        (!chroma||chroma.length===32&&standard.every((n,i)=>value(chroma,i)===n)))
      return {colorSpace:'srgb',assumed:true}
  }
  if (!colorSpace) throw Error('Unsupported PNG color profile or transfer. Convert to sRGB or Display P3 before importing.')
  return {colorSpace,assumed:false}
}

// PNG filters operate on bytes, including the high and low bytes of a
// 16-bit channel separately. Previous rows are local to each Adam7 pass.
function unfilter(kind,row,above,bpp) {
  if (!kind) return
  if (kind>4) invalid()
  for (let i=0;i<row.length;i++) {
    const a=i>=bpp?row[i-bpp]:0, b=above[i]
    if (kind===1) row[i]+=a
    else if (kind===2) row[i]+=b
    else if (kind===3) row[i]+=(a+b)>>>1
    else {
      const c=i>=bpp?above[i-bpp]:0
      const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c)
      row[i]+=pa<=pb&&pa<=pc?a:pb<=pc?b:c
    }
  }
}

const adam7=[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]
const u16=(bytes,i)=>bytes[i]<<8|bytes[i+1]

export async function decodePng16(bytes) {
  const {tags,data}=chunks(bytes)
  const header=tags.get('IHDR')
  if (header.length!==13||header[8]!==16||header[10]||header[11]||header[12]>1) invalid()
  const fields=new DataView(header.buffer,header.byteOffset)
  const width=fields.getUint32(0),height=fields.getUint32(4)
  const kind=header[9], bpp=({0:2,2:6,4:4,6:8})[kind]
  const key=tags.get('tRNS'), exif=tags.get('eXIf')
  if (!bpp||key&&(kind>=4||key.length!==bpp)) invalid()
  const color=await colorInfo(tags)
  const {image,index,stepX}=rasterSurface(width,height,exif?tiffOrientation(exif):1)
  const {raw16}=image
  const passes=[]
  let total=0
  for (const [x,y,dx,dy] of header[12]?adam7:[[0,0,1,1]]) {
    if (x>=width||y>=height) continue
    const size=Math.ceil((width-x)/dx)*bpp
    total+=(size+1)*Math.ceil((height-y)/dy)
    passes.push({x,y,dx,dy,size})
  }
  let row,above,filter,offset=-1
  function startPass() {
    const size=passes[0].size
    row=new Uint8Array(size)
    above=new Uint8Array(size)
  }
  function finishRow() {
    const pass=passes[0], step=stepX*pass.dx
    unfilter(filter,row,above,bpp)
    let at=index(pass.x,pass.y)
    for (let i=0;i<row.length;i+=bpp,at+=step) {
      const r=u16(row,i),g=kind&2?u16(row,i+2):r,b=kind&2?u16(row,i+4):r
      let alpha=kind&4?u16(row,i+bpp-2):65535
      if (key&&u16(key,0)===r&&(kind===0||u16(key,2)===g&&u16(key,4)===b)) alpha=0
      raw16[at]=r
      raw16[at+1]=g
      raw16[at+2]=b
      raw16[at+3]=alpha
      if (alpha!==65535) image.hasAlpha=true
    }
    offset=-1
    pass.y+=pass.dy
    if (pass.y>=height) {
      passes.shift()
      if (passes.length) startPass()
    } else {
      const tmp=above
      above=row
      row=tmp
    }
  }
  startPass()
  const length=await inflate(data,total,part=>{
    for (let i=0;i<part.length;) {
      if (offset<0) {filter=part[i++];offset=0}
      const n=Math.min(row.length-offset,part.length-i)
      row.set(part.subarray(i,i+n),offset)
      i+=n
      offset+=n
      if (offset===row.length) finishRow()
    }
  })
  if (length!==total||passes.length) invalid()
  return {...image,...color}
}
