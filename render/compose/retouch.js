import {patchBounds,patchPins,patchWindow} from '../../lib/patch.js'
import {radiusScale} from '../../lib/optics.js'
import {fitWireStroke} from '../../lib/wire-snap.js'
import {createPng16} from '../../lib/png16.js'
import {uploadRaw} from '../../lib/raw-upload.js'
import {createProgram,createTexture,createTarget} from '../pipeline.js'
import {vertex} from '../shaders.js'
import {createPatches,patchShader} from '../patch.js'

// Develop uses a single texture window. For a long-distance clone we only
// need the local tile and its translated twin, not the pixels between them.
const fragment=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D photo, samplePhoto;
uniform vec2 sourceSize, origin;
uniform vec4 sourceRect, sampleRect, settings;
const bool sceneLinear=false;
#define PATCH_SECOND_WINDOW
${patchShader}
out vec4 result;
void main(){
    vec2 pixel=gl_FragCoord.xy+origin;
    vec2 donor;
    vec3 bias;
    float alpha=patchSource(0,pixel/sourceSize,settings,settings.x,donor,bias);
    result=vec4(0.);
    if(alpha<=0.)return;
    vec4 src=patchRead(donor*sourceSize);
    if(src.a>.99 && patchRead(pixel).a>.99)
        result=vec4(clamp(src.rgb+bias,0.,1.),alpha);
}`

function fit(source,stroke,engine){
  const {width,height,pixels,max}=source
  const {points,mode,pin,snap}=stroke,r=stroke.size/2
  const mark={...patchPins(points,width,height,r),mode,wireDetail:true,radius:r/(radiusScale*Math.min(width,height))}
  if(mode==='auto'){
    const image={width,height,[max===255?'data':'raw16']:pixels}
    fitWireStroke(mark,image,snap,engine,stroke.existing)
  }else if(pin){
    mark.sx=mark.x+pin[0]-points[0][0]
    mark.sy=mark.y+pin[1]-points[0][1]
    if(mark.path.some(([x,y])=>x+mark.sx-mark.x<0||x+mark.sx-mark.x>1||y+mark.sy-mark.y<0||y+mark.sy-mark.y>1)){
      throw Error('The sample would leave the photo. Pick a source farther from the edge.')
    }
  }
  return mark
}

function rect(source,[left,top,right,bottom],pad){
  const {width,height}=source
  const x=Math.max(0,Math.floor(left*width-pad)),y=Math.max(0,Math.floor(top*height-pad))
  const w=Math.min(width,Math.ceil(right*width+pad))-x,h=Math.min(height,Math.ceil(bottom*height+pad))-y
  return {x,y,w,h}
}

function upload(gl,texture,uniform,source,area){
  const {width,height,max,pixels}=source,{x,y,w,h}=area
  gl.uniform4f(uniform,x,y,w,h)
  if(max===65535)return uploadRaw(gl,texture,{width,height,raw16:pixels,raster16:true},area)
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH,width)
  try{
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels,(y*width+x)*4)
  }finally{gl.pixelStorei(gl.UNPACK_ROW_LENGTH,0)}
}

export function createRetoucher(){
  const gl=new OffscreenCanvas(1,1).getContext('webgl2',{antialias:false})
  if(!gl||!gl.getExtension('EXT_color_buffer_float'))throw Error('Retouch needs WebGL 2 with floating-point color support.')
  const {u}=createProgram(gl,vertex,fragment)
  const patches=createPatches(gl,u),target=createTarget(gl,true)
  const texture=createTexture(gl)
  gl.activeTexture(gl.TEXTURE1)
  const donor=createTexture(gl)
  gl.uniform1i(u.samplePhoto,1)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  gl.activeTexture(gl.TEXTURE0)

  function tile(source,mark,r,x,y,w,h){
    const {width:W,height:H}=source
    const bounds={left:x/W,top:y/H,right:(x+w)/W,bottom:(y+h)/H}
    const window=patchWindow(mark,bounds,W,H,r)
    if(!window)return new Uint16Array(4*w*h)
    const {left,top,right,bottom}=window
    const dx=mark.mode==='auto'?0:mark.sx-mark.x,dy=mark.mode==='auto'?0:mark.sy-mark.y
    const local=[left-Math.min(0,dx),top-Math.min(0,dy),right-Math.max(0,dx),bottom-Math.max(0,dy)]
    upload(gl,texture,u.sourceRect,source,rect(source,local,2))
    if(dx||dy){
      const sample=local.map((v,i)=>v+(i%2?dy:dx))
      gl.activeTexture(gl.TEXTURE1)
      upload(gl,donor,u.sampleRect,source,rect(source,sample,2))
      gl.activeTexture(gl.TEXTURE0)
    }else gl.uniform4f(u.sampleRect,0,0,0,0)
    gl.uniform2f(u.origin,x,y)
    target.bind(w,h)
    gl.viewport(0,0,w,h)
    gl.drawArrays(gl.TRIANGLES,0,3)
    return target.read()
  }

  let engine
  return async (source,stroke)=>{
    if(source.max===65535&&!gl.getExtension('EXT_texture_norm16')&&!gl.getExtension('OES_texture_float_linear')){
      throw Error('This GPU cannot sample a 16-bit photo at full precision.')
    }
    const guided=stroke.preset&&stroke.points.length===2
    if(guided&&!engine){
      const {createEngine}=await import('../../engine/index.js')
      engine=await createEngine()
    }
    const mark=fit(source,stroke,guided?engine:null)
    const r=guided?mark.radius*radiusScale*Math.min(source.width,source.height):stroke.size/2
    const {x,y,w:width,h:height}=rect(source,patchBounds(mark.path),r+1)
    const png=createPng16(width,height,source.colorSpace)
    try{
      patches.bind(mark,0)
      gl.uniform2f(u.sourceSize,source.width,source.height)
      gl.uniform4f(u.settings,r,stroke.feather/100,stroke.opacity/100,stroke.match/100)
      let visible=false
      const rows=Math.min(256,Math.floor(1048576/width))
      for(let j=0;j<height;j+=rows)for(let i=0;i<width;i+=512){
        const w=Math.min(width-i,512),h=Math.min(height-j,rows)
        const pixels=tile(source,mark,r,x+i,y+j,w,h)
        if(!visible)for(let k=3;k<pixels.length;k+=4)if(pixels[k]>0){visible=true;break}
        await png.write({x:i,y:j,w,h},pixels)
      }
      if(!visible)throw Error('Keep the brush and its source over opaque photo pixels.')
      const patch={asset:await png.finish(),x,y,width,height,frameWidth:source.width,frameHeight:source.height}
      if(guided)patch.wire={path:mark.path,radius:mark.radius,mode:'auto',wireDetail:true,enabled:true,opacity:stroke.opacity}
      return patch
    }catch(error){
      png.abort()
      throw error
    }
  }
}
