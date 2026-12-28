export const skies={blue:'Blue',cumulus:'Cumulus',rose:'Rose',amber:'Amber'}
const urlPrefix='data:image/jpeg;base64,'
const maxCustom=10*1024*1024
const invalid='Choose a JPEG, PNG or WebP photograph of the sky.'

export function newSky(mask,source,band=[0,1]) {
  return {mask,source,band,axis:[1,0,0,1],flip:false,
    x:0,y:-24,scale:112,amount:100,exposure:0,warmth:0,light:0,edge:0}
}

// Decode only the header of a serialized custom sky before trusting its size.
// A project may refer to a bundled photo or contain a local JPEG, never a URL.
function jpegSize(bytes) {
  if(bytes[0]!==255||bytes[1]!==216)return
  const word=i=>bytes[i]*256+bytes[i+1]
  for(let i=2;i+8<bytes.length;){
    if(bytes[i++]!==255)return
    while(bytes[i]===255)i++
    const marker=bytes[i++],length=word(i)
    if(length<2||marker===218||marker===217)return
    if([192,193,194].includes(marker)&&length>=8)return [word(i+5),word(i+3)]
    i+=length
  }
}

export function validSource(source) {
  if(typeof source!=='string')return false
  if(Object.hasOwn(skies,source))return true
  if(!source.startsWith(urlPrefix+'/9j/')||source.length>maxCustom||(source.length-urlPrefix.length)%4)return false
  try{
    const head=atob(source.slice(urlPrefix.length,urlPrefix.length+16384))
    const size=jpegSize(Uint8Array.from(head,c=>c.charCodeAt(0)))
    return !!size&&size.every(n=>n>=1&&n<=4096)
  }catch{return false}
}

export function validSky(s,masks) {
  if(!s||!Number.isInteger(s.mask)||masks[s.mask]?.type!=='brush'||!validSource(s.source))return false
  const inRange=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
  if(!Array.isArray(s.axis)||s.axis.length!==4||!s.axis.every(n=>[-1,0,1].includes(n)))return false
  const [a,b,c,d]=s.axis
  if(a*a+b*b!==1||c*c+d*d!==1||a*c+b*d!==0)return false
  return Array.isArray(s.band)&&s.band.length===2&&s.band.every(n=>inRange(n,0,1))&&s.band[1]-s.band[0]>=.1&&
    typeof s.flip==='boolean'&&inRange(s.scale,100,350)&&inRange(s.exposure,-3,3)&&
    inRange(s.amount,0,100)&&inRange(s.light,0,100)&&
    ['x','y','warmth','edge'].every(k=>inRange(s[k],-100,100))
}

export function skyUrl(id) {
  if(Object.hasOwn(skies,id))return new URL('../assets/skies/'+id+'.jpg',import.meta.url).href
  if(!validSource(id))throw Error('The saved sky is not a valid local photograph.')
  return id
}

// Cover the visible strip without changing the aspect ratio. Coordinates
// are relative to the uncropped photo at the time the sky was placed.
export function skyLayout(s,ratio,imageRatio) {
  const [a,b,c,d]=s.axis
  const [low,high]=s.band,h=high-low
  const relative=(b?1/ratio:ratio)/imageRatio
  const zoom=s.scale/100
  const u=Math.min(1,relative/h)/zoom,v=u/relative
  const freeX=(1-u)*.5,freeY=(1-v*h)*.5
  const x=(.5-high*.5-low*.5)
  const offset=[.5-s.x*freeX/100,.5+x*v-s.y*freeY/100]
  const sign=s.flip?-1:1
  if(s.flip)offset[0]=1-offset[0]
  const matrix=[a*sign*u,c*v,b*sign*u,d*v]
  return {matrix,offset,step:[freeX/u/100,freeY/v/100]}
}

export function shiftSky(s,layout,x,y,dx,dy) {
  const [a,b,c,d]=s.axis
  const [sx,sy]=layout.step
  const shifted=(p,d,f)=>f<1e-7?p:Math.min(100,Math.max(-100,Math.round(p+d/f)))
  s.x=shifted(x,a*dx+b*dy,sx)
  s.y=shifted(y,c*dx+d*dy,sy)
}

export function fileSize(data) {
  const view=new DataView(data.buffer)
  const id=(p,n)=>String.fromCharCode(...data.subarray(p,p+n))
  if(id(0,8)==='\x89PNG\r\n\x1a\n')return [view.getUint32(16),view.getUint32(20)]
  if(id(0,4)==='RIFF'&&id(8,4)==='WEBP'){
    const u16=p=>view.getUint16(p,true)
    const u24=p=>u16(p)+data[p+2]*65536
    if(id(12,4)==='VP8X')return [u24(24)+1,u24(27)+1]
    if(id(12,4)==='VP8L')return [1+(u16(21)&16383),1+(view.getUint32(21,true)>>14&16383)]
    if(id(12,4)==='VP8 ')return [u16(26)&16383,u16(28)&16383]
    return
  }
  return jpegSize(data)
}

// Normalize orientation and the embedded color profile once. A bounded
// opaque sRGB copy travels with the edit, with no original EXIF or GPS data.
export async function readSky(file) {
  if(!file||file.size<32||file.size>48*1024*1024)throw Error('Choose a sky photograph up to 48 MiB.')
  const dims=fileSize(new Uint8Array(await file.slice(0,524288).arrayBuffer()))
  if(!dims||!dims.every(n=>n>0))throw Error(invalid)
  if(dims[0]*dims[1]>64000000||Math.max(...dims)>32768)throw Error('Choose a sky up to 64 megapixels.')
  const image=await createImageBitmap(file).catch(()=>{throw Error(invalid)})
  const canvas=document.createElement('canvas')
  try{
    const scale=Math.min(1,4096/Math.max(image.width,image.height))
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    for(let y=0;y<canvas.height;y+=128){
      const {data}=ctx.getImageData(0,y,canvas.width,Math.min(canvas.height-y,128))
      for(let i=3;i<data.length;i+=4)if(data[i]<255)throw Error('Choose a sky without transparency.')
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.97))
    if(!blob||blob.size*4/3>=maxCustom)throw Error('This sky has too much detail to embed. Try a smaller photo.')
    const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(blob)
    })
    if(!validSource(url))throw Error(invalid)
    return url
  }finally{image.close();canvas.width=0}
}
