import {createTarget,createTexture} from './pipeline.js'
import {geometry} from './geometry.js'
import {LUT_SIZE} from '../engine/index.js'
import {taggedCube,workingP3} from './cube.js'

// Feed a red-fastest RGB lattice through the actual selective-color shader.
// A spatially masked sample cannot be represented by one output per input.
export function bakeColor(gl,pipeline,engine,settings,highPrecision,input,space) {
  if(space!==undefined&&space!=='srgb'&&space!=='display-p3')throw Error('Choose sRGB or Display P3 for the LUT.')
  const toP3=space===undefined?workingP3(input,settings):space==='display-p3'
  const nativeP3=!!(input?.scene||input?.p3)
  const gradeP3=!!input?.p3&&!input.scene
  const points=(settings.points||[]).filter(p=>p.enabled&&p.mask<0&&p.amount>0)
  if(!taggedCube(settings)&&!points.length&&!settings.mono?.enabled&&toP3===gradeP3)return engine.lut(settings)
  const n=LUT_SIZE,w=n*n,h=n
  const texels=new Float32Array(w*h*4)
  for(let i=0;i<w*h;i++){
    texels[4*i]=(i%n)/(n-1)
    texels[4*i+1]=(Math.floor(i/n)%n)/(n-1)
    texels[4*i+2]=Math.floor(i/w)/(n-1)
    texels[4*i+3]=1
  }
  const tile={x:0,y:0,w,h}
  const texture=createTexture(gl)
  const target=createTarget(gl,highPrecision)
  try {
    for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,texels)
    const s={...settings,points,masks:[],sky:null,optics:{},heals:[],sharpen:0,denoise:0,texture:0,
      clarity:0,dehaze:0,grain:0,vignette:0}
    target.bind(w,h)
    // The uniform lattice is encoded in the requested table space. Emulate
    // the grade in the photo's native space before converting the result.
    const p3=toP3||nativeP3
    pipeline.draw(texture,s,geometry(w,h,{}),{...tile,width:w,height:h,p3},tile,{
      readback:true,preciseGrade:true,toP3,monoP3:nativeP3,
      bakePromote:nativeP3&&!toP3,bakeInSRGB:p3&&!gradeP3,
    })
    const bytes=target.read()
    const colors=new Float32Array(w*h*3)
    for(let i=0;i<w*h;i++)for(let j=0;j<3;j++)colors[i*3+j]=bytes[i*4+j]/(highPrecision?1:255)
    return colors
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    target.dispose()
    gl.deleteTexture(texture)
  }
}
