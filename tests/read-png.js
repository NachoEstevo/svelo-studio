// Independently inflate the encoded wedge and count actual sample values.
// A 16-bit IHDR by itself would also pass an upscaled eight-bit image.
export async function readRow(blob, width, y, p3=false, check=verify) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const fields = new DataView(bytes.buffer)
  const blocks = []
  let profile = false, srgb = false
  for(let i=8; i<bytes.length;) {
    const count = fields.getUint32(i)
    const tag = String.fromCharCode(...bytes.subarray(i+4,i+8))
    if (tag==='IDAT') blocks.push(bytes.subarray(i+8,i+8+count))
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
  const stream = new Blob(blocks).stream().pipeThrough(new DecompressionStream('deflate'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  const stride = width*8+1
  const row = data.subarray(stride*y,stride*(y+1))
  check('Sub-filtered RGBA16 row '+y,row[0]===1 && bytes[24]===16 && bytes[25]===6)
  for(let i=9;i<stride;i++) row[i]+=row[i-8]
  const rgba = []
  for(let i=1;i<stride;i+=2) rgba.push(row[i]*256+row[i+1])
  return rgba
}

function verify(name,ok){
  if(!ok)throw Error(name)
}
