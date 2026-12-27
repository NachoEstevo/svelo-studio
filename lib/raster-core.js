// Decoded RGB(A) is kept as unassociated 16-bit samples. Cap allocation before
// accepting dimensions or starting decompression, even for tiny input files.
export function rasterSurface(width,height,orientation=1) {
  if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=65535)||width*height>64_000_000)
    throw Error('This 16-bit photo exceeds the limit of 64 MP or 65,535 pixels per side.')
  if (!Number.isInteger(orientation)||orientation<1||orientation>8) throw Error('Invalid image orientation.')
  const transpose=orientation>=5
  const w=transpose?height:width, h=transpose?width:height
  const dx=transpose?w:1, dy=transpose?1:w
  const left=[2,3,7,8].includes(orientation), up=[3,4,6,7].includes(orientation)
  // Store the oriented pixels directly. An EXIF rotation needs no extra image.
  const start=((left?width-1:0)*dx+(up?height-1:0)*dy)*4
  const stepX=left?-4*dx:4*dx, stepY=up?-4*dy:4*dy
  const image={width:w,height:h,raw16:new Uint16Array(w*h*4),hasAlpha:false}
  return {image,stepX,index:(x,y)=>start+x*stepX+y*stepY}
}

// Feed short slices so a badly compressed stream can be stopped before an
// entire expansion accumulates in memory. Check both the cap and zlib trailer.
export async function inflate(chunks,limit,consume) {
  if (typeof DecompressionStream==='undefined') throw Error('This browser cannot decompress this image.')
  let i=0, offset=0, length=0
  const source=new ReadableStream({pull(controller) {
    while (i<chunks.length&&offset>=chunks[i].length) {i++;offset=0}
    if (i===chunks.length) return controller.close()
    controller.enqueue(chunks[i].subarray(offset,offset+8192))
    offset+=8192
  }})
  await source.pipeThrough(new DecompressionStream('deflate')).pipeTo(new WritableStream({
    write(bytes) {
      length+=bytes.length
      if (length>limit) throw Error('Inflated image data exceeds its declared size.')
      consume(bytes)
    }
  }))
  return length
}
