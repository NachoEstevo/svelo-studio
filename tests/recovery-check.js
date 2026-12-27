// Read the production shader's added signal directly in native sensor units.
// Avoid display rendering, the camera matrix and any highlight rolloff.
import {reconstructionShader,reconstructionHalo} from '../render/reconstruct.js'
import {uploadRaw} from '../lib/raw-upload.js'

export const width=768,height=640

export function createProbe(gl,fragment=reconstructionShader){
  const program=gl.createProgram()
  function attach(type,code){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,'#version 300 es\n'+code)
    gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER,`
    void main(){
      vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(p*2.-1.,0.,1.);
    }`)
  attach(gl.FRAGMENT_SHADER,`
    precision highp float;
    precision highp int;
    uniform highp sampler2D photo;
    uniform vec3 sensorLimit;
    uniform vec2 sourceSize;
    uniform vec4 sourceRect;
    uniform bool recoveryLegacy;
    const vec2 lensFringe=vec2(0.);
    const float reconstruction=1.;
    out highp uvec4 packedResult;
    ${fragment}
    void main(){
      vec2 uv=gl_FragCoord.xy/sourceRect.zw;
      vec3 added=reconstruct(uv,textureLod(photo,uv,0.).rgb,vec2(0.),vec2(0.))/sensorLimit;
      bool valid=all(greaterThanEqual(added,vec3(0.))) && all(lessThanEqual(added,vec3(1.0001)));
      packedResult=uvec4(round(added*65535.),valid?1u:0u);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const target=gl.createRenderbuffer(),frame=gl.createFramebuffer(),texture=gl.createTexture()
  gl.bindRenderbuffer(gl.RENDERBUFFER,target)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA16UI,width,height)
  gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,target)
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No integer readback.')
  gl.viewport(0,0,width,height)
  gl.uniform4f(gl.getUniformLocation(program,'sourceRect'),0,0,width,height)
  gl.bindTexture(gl.TEXTURE_2D,texture)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR)
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
  const result=new Uint32Array(4*width*height)
  function read({raw16,limits,size},legacy=false){
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
    gl.useProgram(program)
    uploadRaw(gl,texture,{raw16,width,height})
    gl.uniform3fv(gl.getUniformLocation(program,'sensorLimit'),limits)
    gl.uniform2fv(gl.getUniformLocation(program,'sourceSize'),size)
    gl.uniform1i(gl.getUniformLocation(program,'recoveryLegacy'),legacy)
    gl.drawArrays(gl.TRIANGLES,0,3)
    gl.readPixels(0,0,width,height,gl.RGBA_INTEGER,gl.UNSIGNED_INT,result)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to read shader output.')
    return result
  }
  function close(){
    gl.deleteProgram(program)
    gl.deleteTexture(texture)
    gl.deleteFramebuffer(frame)
    gl.deleteRenderbuffer(target)
  }
  return {read,close}
}

export function extract({rgba,width:w,height:h,scene},{x,y,shift},reference=false){
  if(reference){x+=shift[0];y+=shift[1]}
  if(x<0||x+width>w||y<0||y+height>h)throw Error('Crop outside the camera frame.')
  const raw16=new Uint16Array(width*height*4)
  for(let row=0;row<height;row++){
    const offset=4*((row+y)*w+x)
    raw16.set(rgba.subarray(offset,offset+4*width),row*width*4)
  }
  return {raw16,limits:scene.clipLevels,size:[w,h]}
}

// Clip a known reference only after demosaicing. Preserve the measured
// white-balance scaling when submitting this simulated input to the GPU.
export function simulate(original,ev){
  const raw16=original.raw16.slice(),gain=2**ev
  const max=original.limits.map(v=>Math.round(v*65535))
  for(let j=0;j<raw16.length;j+=4)for(let c=0;c<3;c++)raw16[j+c]=Math.min(max[c],raw16[j+c]*gain)
  return {...original,raw16}
}

function empty(){
  return {n:0,changed:0,better:0,worse:0,halo:0,before:0,after:0,half:0}
}

function tally(row,base,full,mid,halo){
  row.n++
  row.before+=base
  row.after+=full
  row.half+=mid
  if(full<base-.001)row.better++
  if(full>base+.001)row.worse++
  if(halo)row.halo++
}

function summarize(row){
  const {before,after,half,n,...stats}=row
  const mean=x=>n?Math.round(1e6*x/n)/1e6:null
  return {n,...stats,off:mean(before),half:mean(half),full:mean(after)}
}

// Score a clipped channel once. Changes to surviving channels would indicate
// a different class of defect and are checked on all pixels independently.
export function score(shot,ref,added,gain,measured=false){
  const source=shot.raw16,ref16=ref.raw16
  const observed=shot.limits.map(v=>1/(65535*v)),normal=ref.limits.map(v=>1/(65535*v))
  const one=empty(),two=empty(),edge=empty(),all=empty()
  const pad=reconstructionHalo,offsets=[-4*width,-4,4,4*width]
  let within=0,candidates=0,safe=0,complete=0,worst=0,location
  for(let y=pad;y<height-pad;y++)for(let x=pad;x<width-pad;x++){
    const i=(y*width+x)*4
    if(added[i+3]!==1)throw Error('Invalid reconstruction signal.')
    let missing=0,guide=false,valid=true
    for(let c=0;c<3;c++){
      const v=source[i+c]*observed[c],u=ref16[i+c]*normal[c]
      if(v>.997)missing++
      if(v<.996&&added[i+c])throw Error('Unexpected change in a surviving channel.')
      if(u>=.94)valid=false
      if(v>.03&&v<.94){
        guide=true
        // Mismatches on *surviving* channels flag motion and changing light.
        if(measured&&Math.abs(v-u*gain)>.05+.06*v)valid=false
      }
    }
    if(!missing){safe++;continue}
    if(missing===3){
      if(added[i]+added[i+1]+added[i+2])throw Error('Fully clipped pixel changed.')
      complete++
      continue
    }
    candidates++
    if(!valid||!guide)continue
    within++
    for(let c=0;c<3;c++){
      const j=i+c,v=source[j]*observed[c]
      if(v<=.997)continue
      const target=ref16[j]*normal[c]*gain
      const delta=added[j]/65535
      const base=Math.abs(v-target),full=Math.abs(v+delta-target),mid=Math.abs(v+.5*delta-target)
      // Compare to the brightest true value in the local 3 × 3 footprint.
      // A new overshoot by 5% of sensor range is a candidate bright fringe.
      let peak=target,boundary=false
      if(full>base+.05){
        for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
          peak=Math.max(peak,ref16[j+4*(a+b*width)]*normal[c]*gain)
        }
      }
      const halo=full>base+.05&&v+delta>peak+.05
      for(const d of offsets)if(source[j+d]*observed[c]<.995){boundary=true;break}
      for(const row of [all,missing===1?one:two,boundary?edge:null]){
        if(!row)continue
        if(delta>.001)row.changed++
        tally(row,base,full,mid,halo)
      }
      if(full-base>worst){worst=full-base;location=[x,y,c]}
    }
  }
  return {candidates,within,safe,complete,worst:Math.round(worst*1e5)/1e5,location,
    all:summarize(all),one:summarize(one),two:summarize(two),edge:summarize(edge)}
}
