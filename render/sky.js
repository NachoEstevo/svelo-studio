import {skyLayout,skyUrl} from '../lib/sky.js'

const cache=new Map(),pending=new Map()
export function skyReady(sky) {
  return !sky||cache.has(sky.source)
}

function averageLight(image) {
  const probe=document.createElement('canvas')
  probe.width=probe.height=12
  const ctx=probe.getContext('2d')
  if(!ctx)return null
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(image,0,0,12,12)
  const pixels=ctx.getImageData(0,0,12,12).data
  const avg=[0,0,0]
  for(let i=0;i<pixels.length;i+=4){
    // All replacement sources are opaque JPEGs. A transparent draw can
    // look like black RGB even though no photograph was decoded.
    if(pixels[i+3]!==255)return null
    for(let c=0;c<3;c++){
      const v=pixels[i+c]/255
      avg[c]+=(v<.04045?v/12.92:((v+.055)/1.055)**2.4)/144
    }
  }
  return avg
}

function drawSky(image,willReadFrequently) {
  const {width:w,height:h}=image
  const scale=Math.min(1,4096/Math.max(w,h))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(w*scale))
  canvas.height=Math.max(1,Math.round(h*scale))
  const paint=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently})
  if(paint){
    paint.imageSmoothingQuality='high'
    paint.drawImage(image,0,0,canvas.width,canvas.height)
    const average=averageLight(canvas)
    if(average)return {image:canvas,average,ratio:w/h}
  }
  canvas.width=0
  return null
}

async function decode(source) {
  // WebKit can resolve HTMLImageElement.decode() before the first canvas
  // draw has usable pixels. Decode an owned bitmap, then validate coverage
  // before caching. A CPU-backed retry keeps the requested resolution.
  const url=skyUrl(source)
  let image
  try{
    const response=await fetch(url)
    if(response.ok)image=await createImageBitmap(await response.blob())
  }catch{throw Error('The replacement sky could not be opened.')}
  if(!image)throw Error('The replacement sky could not be opened.')
  let entry
  try{
    const {width:w,height:h}=image
    if(!w||!h||Math.max(w,h)>6144||w*h>20000000)throw Error('The sky photo is too large.')
    entry=drawSky(image,false)??drawSky(image,true)
    if(!entry)throw Error('The replacement sky could not be drawn. Try a smaller photograph.')
  }finally{image.close()}
  cache.set(source,entry)
  if(cache.size>2){
    const oldest=cache.keys().next().value
    cache.get(oldest).image.width=0
    cache.delete(oldest)
  }
  return entry
}

export async function prepareSky(sky) {
  if(!sky)return
  const source=sky.source
  if(cache.has(source)){
    const entry=cache.get(source)
    cache.delete(source)
    cache.set(source,entry)
    return entry
  }
  if(!pending.has(source))pending.set(source,decode(source).finally(()=>pending.delete(source)))
  return pending.get(source)
}

export function skyPosition(s,ratio) {
  const entry=cache.get(s.source)
  if(entry)return skyLayout(s,ratio,entry.ratio)
}

// WebGL decodes sRGB texels before filtering. Mipmaps keep the same sky in
// small previews and full output without sampling individual distant pixels.
export function createSky(gl,u) {
  const texture=gl.createTexture(),target=gl.TEXTURE_2D
  let loaded
  gl.activeTexture(gl.TEXTURE9)
  gl.bindTexture(target,texture)
  gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.uniform1i(u.skyLayer,9)
  function upload(entry){
    gl.activeTexture(gl.TEXTURE9)
    try{
      if(entry){
        gl.texImage2D(target,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,entry.image)
        gl.generateMipmap(target)
      }else gl.texImage2D(target,0,gl.SRGB8_ALPHA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to load the sky into graphics memory.')
      loaded=entry
    }finally{gl.activeTexture(gl.TEXTURE0)}
  }
  upload(null)
  function bind({sky:s,masks},ratio) {
    const active=s&&s.amount>0&&masks?.[s.mask]?.enabled
    gl.uniform1i(u.skyMask,active?s.mask:-1)
    if(!active){
      if(loaded&&!s)upload(null)
      return
    }
    const entry=cache.get(s.source)
    if(!entry)throw Error('Sky needs to be loaded.')
    if(entry!==loaded)upload(entry)
    const {matrix,offset}=skyLayout(s,ratio,entry.ratio)
    gl.uniformMatrix2fv(u.skyMatrix,false,matrix)
    gl.uniform2fv(u.skyOffset,offset)
    const t=s.warmth/100
    gl.uniform3f(u.skyGain,2**(s.exposure+.6*t),2**s.exposure,2**(s.exposure-.7*t))
    gl.uniform3fv(u.skyLight,entry.average)
    gl.uniform3f(u.skyBlend,s.amount/100,s.light/100,s.edge/100)
  }
  return {bind,dispose(){gl.deleteTexture(texture)}}
}

export const skyShader=`
uniform highp sampler2D skyLayer;
uniform int skyMask;
uniform mat2 skyMatrix;
uniform vec2 skyOffset;
uniform vec3 skyGain,skyLight,skyBlend;

float skyMatte(vec2 coord,vec3 reference) {
    int i=skyMask;
    float alpha=maskWeights[i];
    float amount=abs(skyBlend.z);
    if(amount==0.)return alpha;
    vec2 stepUV=(1.+2.*amount)/vec2(textureSize(paint,0).xy);
    float adjacent=alpha;
    for(int k=0;k<8;k++){
        vec2 d=vec2(k%3-1,k/3-1);
        if(k==4)d=vec2(1.);
        float a=nearbyMask(i,coord+d*stepUV,reference);
        adjacent=skyBlend.z>0.?max(a,adjacent):min(a,adjacent);
    }
    return mix(alpha,adjacent,amount);
}

vec3 replaceSky(vec3 color,vec2 coord,vec3 reference) {
    vec2 p=skyMatrix*(coord-.5)+skyOffset;
    vec3 incoming=texture(skyLayer,p).rgb*skyGain;
    float a=skyMatte(coord,reference);
    if(a==0.&&skyBlend.y==0.)return color;
    vec3 base=linearize(color);
    if(skyBlend.y>0.){
        vec3 sky=skyLight*skyGain+.008;
        float y=luminance(sky);
        vec3 adaptation=clamp(log2(sky/y),-1.5,1.5)*.32+clamp(log2(y/.33),-2.,1.)*.42;
        base*=exp2(adaptation*skyBlend.y*skyBlend.x);
    }
    if(wide)incoming=linearP3(incoming);
    // Local RAW adjustments already affected the original pre-tone. Apply
    // them independently to the new sky. Raster local edits run downstream.
    if(sceneLinear)for(int i=0;i<6;i++){
        if(i>=maskCount)break;
        if(shape[i].w>.5)incoming=localLight(incoming,corrections[i],localTone[i],maskWeights[i]);
    }
    return encodeRGB(clamp(mix(base,incoming,a*skyBlend.x),0.,1.));
}
`
