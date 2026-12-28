import {pngChunk} from '../../lib/png16.js'

// RGBA8. Keep at most one strip of raw output in memory, with no unbounded
// destination canvas or intermediate image for a large transparent export.
export async function encodeBands(width,height,render,signal,onProgress){
  const header=new Uint8Array(13),info=new DataView(header.buffer)
  info.setUint32(0,width)
  info.setUint32(4,height)
  header[8]=8
  header[9]=6
  const chunks=[Uint8Array.of(137,80,78,71,13,10,26,10),pngChunk('IHDR',header)]
  const encoder=new CompressionStream('deflate')
  const writer=encoder.writable.getWriter()
  let error
  const drained=encoder.readable.pipeTo(new WritableStream({
    write(bytes){
      if(bytes.length)chunks.push(pngChunk('IDAT',bytes))
    }
  })).catch(e=>{error=e})
  const stride=width*4
  const rows=Math.max(64,64*Math.floor(2097152/(width*64)))
  try{
    for(let y=0;y<height;y+=rows){
      const h=Math.min(rows,height-y)
      const ctx=await render(y,h,true)
      const rgba=ctx.getImageData(0,0,width,h).data
      const band=new Uint8Array((stride+1)*h)
      for(let row=0;row<h;row++){
        const start=row*stride,out=row*(stride+1)
        // PNG Sub filter on the unassociated bytes returned by getImageData.
        band[out]=1
        band.set(rgba.subarray(start,start+4),out+1)
        for(let i=4;i<stride;i++)band[out+1+i]=rgba[start+i]-rgba[start+i-4]
      }
      await writer.write(band)
      signal?.throwIfAborted()
      onProgress?.((y+h)/height)
      if(y+h<height)await new Promise(resolve=>setTimeout(resolve,0))
    }
    await writer.close()
    await drained
    if(error)throw error
    chunks.push(pngChunk('IEND',new Uint8Array()))
    return new Blob(chunks,{type:'image/png'})
  }catch(e){
    writer.abort().catch(()=>{})
    throw e
  }
}
