import {cubes} from '../engine/cube.js'

// Treat a true pass-through as no edit. Promoting an sRGB image just to
// run an identity table would change the gamut of downstream corrections.
const identities=new WeakMap()
function identity(table) {
  if(identities.has(table))return identities.get(table)
  const {size,data,min,max}=table
  let same=min.every(x=>x===0)&&max.every(x=>x===1)
  for(let i=0;same&&i<data.length;i+=3){
    let at=i/3
    for(let c=0;c<3;c++){
      if(Math.abs(data[i+c]-(at%size)/(size-1))>1e-6){same=false;break}
      at=Math.floor(at/size)
    }
  }
  identities.set(table,same)
  return same
}

export function taggedCube(settings) {
  const table=settings?.lutId&&cubes.get(settings.lutId)
  return table?.space?table:null
}

function active(table,settings) {
  return table&&(settings.lutAmount??100)>0&&!identity(table)
}

export function workingP3(input,settings) {
  if(input?.scene||input?.p3)return true
  const table=taggedCube(settings)
  return table?.space==='display-p3'&&active(table,settings)
}

// A separate native-size grid keeps a 65³ LUT intact. Only the intensity
// uniform changes during a drag. Untagged library tables stay in Blood.
export function createCube(gl,u) {
  const texture=gl.createTexture(),target=gl.TEXTURE_3D
  const linear=!!gl.getExtension('OES_texture_float_linear')
  gl.activeTexture(gl.TEXTURE12)
  gl.bindTexture(target,texture)
  gl.uniform1i(u.cubeGrid,12)
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(target,k,linear?gl.LINEAR:gl.NEAREST)
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
    gl.texParameteri(target,k,gl.CLAMP_TO_EDGE)
  gl.texImage3D(target,0,gl.RGB32F,1,1,1,0,gl.RGB,gl.FLOAT,null)
  gl.activeTexture(gl.TEXTURE0)
  let last

  function upload(table) {
    gl.activeTexture(gl.TEXTURE12)
    try{
      const {size,data,min,max}=table
      gl.texImage3D(target,0,gl.RGB32F,size,size,size,0,gl.RGB,gl.FLOAT,data)
      if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to load the color LUT into graphics memory.')
      gl.uniform3fv(u.cubeMin,min)
      gl.uniform3fv(u.cubeSpan,max.map((v,i)=>v-min[i]))
      gl.uniform1i(u.cubeP3,table.space==='display-p3')
      last=table
    }finally{gl.activeTexture(gl.TEXTURE0)}
  }

  function bind(settings,input,options) {
    const table=taggedCube(settings)
    const use=active(table,settings)
    const sourceP3=!!(input.scene||input.p3||options.wide)
    const wide=sourceP3||!!(use&&table.space==='display-p3')
    gl.uniform1i(u.sourceP3,sourceP3)
    gl.uniform1i(u.monoAsSRGB,wide&&!(options.monoP3??sourceP3))
    gl.uniform1i(u.bakePromote,!!options.bakePromote)
    gl.uniform1i(u.bakeInSRGB,!!options.bakeInSRGB)
    gl.uniform1f(u.cubeSize,use?table.size:0)
    if(use){
      if(last!==table)upload(table)
      gl.uniform1i(u.cubeLinear,linear&&!options.preciseGrade)
      gl.uniform1f(u.cubeAmount,Math.min(100,settings.lutAmount??100)/100)
    }
    const grade=table?{...settings,lutId:'',lutAmount:100}:settings
    return {grade,wide}
  }

  return {bind,dispose(){gl.deleteTexture(texture)}}
}

export const cubeShader=`
uniform highp sampler3D cubeGrid;
uniform float cubeSize,cubeAmount;
uniform vec3 cubeMin,cubeSpan;
uniform bool cubeP3,cubeLinear,monoAsSRGB,bakePromote,bakeInSRGB;

vec3 sampleCube(vec3 c) {
    vec3 idx=clamp((c-cubeMin)/cubeSpan,0.,1.)*(cubeSize-1.);
    vec3 edited=cubeLinear?texture(cubeGrid,(idx+.5)/cubeSize).rgb:
        trilinear(cubeGrid,idx,cubeSize-1.);
    return clamp(mix(c,edited,cubeAmount),0.,1.);
}

// Work on the bounded sRGB projection, then add only the linear change
// back to the original P3 color. This preserves its wide-gamut residual.
vec3 editInSRGB(vec3 c,bool useCube) {
    vec3 p3=linearize(c);
    vec3 rgb=clamp(toSRGB*p3,0.,1.);
    vec3 encoded=encodeRGB(rgb);
    vec3 edited=useCube?sampleCube(encoded):graded(encoded);
    p3+=linearP3(linearize(edited)-rgb);
    return encodeRGB(fitGamut(p3,p3Y(p3)));
}

vec3 rasterGrade(vec3 c) {
    if(bakePromote)c=p3Output(c);
    return bakeInSRGB?editInSRGB(c,false):graded(c);
}

vec3 applyCube(vec3 c) {
    if(cubeSize==0.)return c;
    if(cubeP3)return sampleCube(sourceP3?c:p3Output(c));
    return sourceP3?editInSRGB(c,true):sampleCube(c);
}
`
