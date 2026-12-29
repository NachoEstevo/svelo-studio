// OpenEXR scanline version 2. Each uncompressed block holds a single
// scanline with three FLOAT channels, in alphabetical order B G R.
// https://openexr.com/en/latest/OpenEXRFileLayout.html
const ascii=text=>new TextEncoder().encode(text+'\0')
const integer=n=>Uint8Array.of(n,n>>>8,n>>>16,n>>>24)
function floats(...numbers){
  const data=new DataView(new ArrayBuffer(numbers.length*4))
  numbers.forEach((n,i)=>data.setFloat32(i*4,n,true))
  return data.buffer
}

export function exrHeader(width,height,space){
  if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=65536)||width*height>64e6)
    throw RangeError('Crop the image to 64 MP or less for a float OpenEXR.')
  if(!['srgb','display-p3'].includes(space))throw Error('Choose sRGB or P3 primaries.')
  const parts=[integer(20000630),integer(2)]
  function attribute(name,type,...payload){
    const value=new Blob(payload)
    parts.push(ascii(name),ascii(type),integer(value.size),value)
  }
  const channels=['B','G','R'].flatMap(name=>[ascii(name),integer(2),integer(0),integer(1),integer(1)])
  attribute('channels','chlist',...channels,Uint8Array.of(0))
  attribute('compression','compression',Uint8Array.of(0))
  const box=[integer(0),integer(0),integer(width-1),integer(height-1)]
  attribute('dataWindow','box2i',...box)
  attribute('displayWindow','box2i',...box)
  attribute('lineOrder','lineOrder',Uint8Array.of(0))
  attribute('pixelAspectRatio','float',floats(1))
  attribute('screenWindowCenter','v2f',floats(0,0))
  attribute('screenWindowWidth','float',floats(1))
  const rg=space==='display-p3'?[.68,.32,.265,.69]:[.64,.33,.30,.60]
  attribute('chromaticities','chromaticities',floats(...rg,.15,.06,.3127,.3290))
  attribute('software','string',new TextEncoder().encode('Svelo'))
  const header=new Blob([...parts,Uint8Array.of(0)])
  const offsets=new DataView(new ArrayBuffer(8*height))
  const first=header.size+offsets.byteLength
  // 64-bit offsets. The file limit keeps the upper word zero.
  for(let y=0;y<height;y++)offsets.setUint32(8*y,first+y*(8+12*width),true)
  return new Blob([header,offsets])
}
