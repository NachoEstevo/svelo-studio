// Independently inflate the encoded wedge and count actual sample values.
// A 16-bit IHDR by itself would also pass an upscaled eight-bit image.
export async function readRow(blob, width, y, p3=false, check=verify) {
  const rows=await readRows(blob,width,[y],p3,check)
  return Array.from(rows.get(y))
}

// The encoder uses the PNG Sub filter, so rows are independent. Keep
// only the requested rows when inspecting a full-resolution RAW export.
export async function readRows(blob, width, indices, p3=false, check=verify) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const fields = new DataView(bytes.buffer)
  const blocks = []
  let profile = false, srgb = false
  for(let i=8; i<bytes.length;) {
    const count = fields.getUint32(i)
    const tag = String.fromCharCode(...bytes.subarray(i+4,i+8))
    if (tag==='IDAT') blocks.push(blob.slice(i+8,i+8+count))
    if (tag==='sRGB') srgb=true
    if (tag==='iCCP') {
      const chunk = bytes.subarray(i+8,i+8+count)
      const start = chunk.indexOf(0)+2
      const stream = new Blob([chunk.subarray(start)]).stream().pipeThrough(new DecompressionStream('deflate'))
      const icc = new Uint8Array(await new Response(stream).arrayBuffer())
      profile = String.fromCharCode(...chunk.subarray(0,start-2))==='Display P3' &&
        String.fromCharCode(...icc.subarray(36,40))==='acsp'
    }
    i += count+12
  }
  if(p3) check('P3 PNG embeds an ICC profile with no conflicting sRGB tag',profile && !srgb)
  const wanted=new Set(indices),rows=new Map()
  const stride=width*8+1,row=new Uint8Array(stride)
  const reader=new Blob(blocks).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  let y=0,used=0
  while(true) {
    const {value,done}=await reader.read()
    if(done)break
    for(let start=0;start<value.length;) {
      const size=Math.min(value.length-start,stride-used)
      if(wanted.has(y))row.set(value.subarray(start,start+size),used)
      start+=size
      used+=size
      if(used!==stride)continue
      if(wanted.has(y)) {
        verify('PNG Sub filter',row[0]===1)
        for(let i=9;i<stride;i++)row[i]+=row[i-8]
        const rgba=new Uint16Array(width*4)
        for(let i=1;i<stride;i+=2)rgba[(i-1)/2]=row[i]*256+row[i+1]
        rows.set(y,rgba)
      }
      used=0
      y++
    }
  }
  check('Sub-filtered RGBA16 '+(wanted.size===1?'row '+indices[0]:wanted.size+' rows'),
    used===0 && fields.getUint32(16)===width && fields.getUint32(20)===y &&
    bytes[24]===16 && bytes[25]===6 && rows.size===wanted.size)
  return rows
}

function verify(name,ok){
  if(!ok)throw Error(name)
}
