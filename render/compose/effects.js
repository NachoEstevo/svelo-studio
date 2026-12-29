import {p3Transfer} from './preview-space.js'

// Canvas filters differ between engines. Grade premultiplied RGB channels
// in one pass on both platforms. Separable blur samples premultiplied alpha
// too, avoiding a dark rim on transparent subjects and letterforms.
const vertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.0-1.0,0.,1.);
}`
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D photo;
uniform vec3 grade;
uniform bool adjustment;
uniform bool straight;
uniform vec3 lumaWeights;
uniform vec2 stepUV;
uniform float weight[13];
uniform int radius;
out vec4 fragment;
void main(){
  vec4 p=texture(photo,uv)*weight[0];
  for(int i=1;i<=12;++i){
    if(i>radius)break;
    vec2 offset=float(i)*stepUV;
    p+=(texture(photo,uv+offset)+texture(photo,uv-offset))*weight[i];
  }
  vec3 color=(p.rgb*grade.x-.5*p.a)*grade.y+.5*p.a;
  float luma=dot(color,lumaWeights);
  vec3 graded=clamp(mix(vec3(luma),color,grade.z),0.,p.a);
  fragment=vec4((adjustment||straight)?graded/max(p.a,1e-6):graded,adjustment?1.:p.a);
}`

function kernel(sigma){
  const weights=new Float32Array(13)
  const radius=Math.min(12,Math.ceil(3*sigma))
  let sum=1
  weights[0]=1
  for(let i=1;i<=radius;i++){
    weights[i]=Math.exp(-.5*i*i/(sigma*sigma))
    sum+=2*weights[i]
  }
  return {weights:weights.map(w=>w/sum),radius}
}

function texture(gl){
  const t=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,t)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  return t
}

export function effects(colorSpace='srgb'){
  const canvas=document.createElement('canvas')
  const gl=canvas.getContext('webgl2',{antialias:false,depth:false,premultipliedAlpha:true})
  if(!gl)throw Error('Enable WebGL 2 to adjust a layer.')
  const program=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Could not initialize layer effects.')
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
  const uniform=name=>gl.getUniformLocation(program,name)
  const grade=uniform('grade'),step=uniform('stepUV'),weights=uniform('weight[0]'),radius=uniform('radius')
  const adjustment=uniform('adjustment'),straight=uniform('straight')
  const wide=colorSpace==='display-p3'
  gl.uniform3fv(uniform('lumaWeights'),wide?[.228975,.691739,.079287]:[.2126,.7152,.0722])
  const input=texture(gl),horizontal=texture(gl)
  const target=gl.createFramebuffer()
  let w,h,transfer
  function filter(source,layer,sigma){
    const {width,height}=source||canvas
    if(canvas.width!==width)canvas.width=width
    if(canvas.height!==height)canvas.height=height
    gl.viewport(0,0,width,height)
    gl.bindTexture(gl.TEXTURE_2D,input)
    if(source&&transfer?.rawInput){
      const frame=source.getContext('2d').getImageData(0,0,width,height,{colorSpace})
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(frame.data.buffer))
    }else if(source)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source)
    const kernel1d=kernel(sigma)
    gl.uniform1fv(weights,kernel1d.weights)
    gl.uniform1i(radius,kernel1d.radius)
    gl.uniform1i(adjustment,layer.type==='adjustment'?1:0)
    if(sigma>0){
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      if(w!==width||h!==height){
        gl.bindTexture(gl.TEXTURE_2D,horizontal)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,horizontal,0)
        w=width;h=height
        gl.bindTexture(gl.TEXTURE_2D,input)
      }
      gl.uniform1i(straight,0)
      gl.uniform3f(grade,1,1,1)
      gl.uniform2f(step,1/width,0)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.bindTexture(gl.TEXTURE_2D,horizontal)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    }
    gl.uniform1i(straight,transfer?1:0)
    gl.uniform2f(step,0,1/height)
    gl.uniform3f(grade,1+(layer.brightness||0)/100,1+(layer.contrast||0)/100,1+(layer.saturation||0)/100)
    gl.drawArrays(gl.TRIANGLES,0,3)
    const output=transfer?transfer.read(width,height):canvas
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('The graphics device could not adjust this layer.')
    return output
  }
  function dispose(){
    transfer?.dispose()
    gl.deleteTexture(input)
    gl.deleteTexture(horizontal)
    gl.deleteFramebuffer(target)
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    canvas.width=0
  }
  if(wide){
    try{transfer=p3Transfer(gl,filter)}
    catch(error){dispose();throw error}
  }
  return {filter,dispose}
}
