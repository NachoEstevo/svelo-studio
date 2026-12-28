import {createLayer} from '../lib/compose/document-layer.js'

// Inspect the real PNG stream without asking the browser for a second 400 MB
// raster. A valid zlib checksum also guards against truncated or missing data.
async function inspect(blob,width,height){
  const bytes=new Uint8Array(await blob.arrayBuffer())
  const data=new DataView(bytes.buffer)
  const image=[]
  if(data.getUint32(16)!==width||data.getUint32(20)!==height)throw Error('Unexpected image size')
  for(let offset=8;offset<bytes.length;){
    const length=data.getUint32(offset)
    const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8))
    if(type==='IDAT')image.push(bytes.subarray(offset+8,offset+8+length))
    offset+=12+length
  }
  let index=0
  const stream=new ReadableStream({
    pull(controller){
      if(index<image.length)controller.enqueue(image[index++])
      else controller.close()
    }
  })
  const reader=stream.pipeThrough(new DecompressionStream('deflate')).getReader()
  const stride=width*4+1,line=new Uint8Array(stride)
  let cursor=0,y=0,samples=0
  const corner=[32,48,64,255]
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    for(let start=0;start<value.length;){
      const count=Math.min(value.length-start,stride-cursor)
      line.set(value.subarray(start,start+count),cursor)
      start+=count
      cursor+=count
      if(cursor!==stride)continue
      if(line[0]!==1)throw Error('Expected PNG Sub filter')
      if(y%127===0||y===height-1||y===height/2){
        for(let i=5;i<stride;i++)line[i]+=line[i-4]
        if(corner.some((v,i)=>Math.abs(line[i+1]-v)>1||Math.abs(line[stride-4+i]-v)>1)){
          throw Error('Unexpected edge pixel at row '+y)
        }
        if(y===height/2&&!corner.some((v,i)=>Math.abs(line[1+2*width+i]-v)>4)){
          throw Error('Photo missing at the center')
        }
        samples++
      }
      y++
      cursor=0
    }
  }
  if(cursor||y!==height)throw Error('Wrong number of decompressed rows')
  return samples
}

export async function limits(api,check,log){
  const asset=await (await fetch('../assets/photos/1.jpg')).blob()
  const image=await createImageBitmap(asset)
  const sources=new Map([[asset,image]])
  try{
    for(const [width,height] of [[16384,1024],[1024,16384],[10000,10000]]){
      const layers=[
        createLayer('fill',{width,height,color:'#406080'}),
        createLayer('image',{
          asset,width:image.width,height:image.height,x:width/2,y:height/2,
          scale:width*.975/image.width
        }),
        createLayer('adjustment',{brightness:-50})
      ]
      const start=performance.now()
      let strips=0
      const blob=await api.exportImage({width,height,layers},sources,{onProgress:()=>strips++})
      const elapsed=Math.round(performance.now()-start)
      const samples=await inspect(blob,width,height)
      const label=width+'×'+height+' PNG'
      log(label+' · '+elapsed+' ms · '+strips+' strips · '+blob.size+' bytes · '+samples+' rows sampled')
      check(label+' pixel and stream verification',samples>0)
    }
  }finally{image.close()}
}
