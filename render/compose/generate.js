import {sceneMap} from '../../lib/compose/scene.js'
import {guideTexture} from '../../lib/compose/guided-fill.js'
import {reconstructionEngine} from '../../engine/reconstruct.js'
import {modelRunner} from '../../lib/selection-model.js'

const base=new URL('../../assets/subject/',import.meta.url)
let session

// Shape and contrast are predicted relative to the visible surroundings.
// Exclude even the feather from the model and from its normalization.
function infer(runner,tensor){
  const mean=[0,0,0]
  let count=0,square=0
  for(let i=0;i<tensor.length;i+=4){
    if(tensor[i]<0)continue
    count++
    for(let c=0;c<3;c++){
      const v=tensor[i+1+c]
      mean[c]+=v
      square+=v*v
    }
  }
  if(!count)throw Error('Leave more unselected area around the subject.')
  for(let c=0;c<3;c++)mean[c]/=count
  const scale=Math.sqrt(.025+Math.max(0,square/count-mean.reduce((s,v)=>s+v*v,0))/3)
  const input=runner.input()
  if(input.length!==tensor.length)throw Error('Invalid reconstruction model.')
  for(let i=0;i<tensor.length;i+=4){
    const known=tensor[i]>0
    input[i]=tensor[i]
    for(let c=0;c<3;c++)input[i+c+1]=known?(tensor[i+c+1]-mean[c])/scale:0
  }
  const rgb=runner.infer()
  for(let i=0;i<rgb.length;i+=3)for(let c=0;c<3;c++)rgb[i+c]=rgb[i+c]*scale+mean[c]
  return rgb
}

export function prepareGenerator(){
  return session??=Promise.all([reconstructionEngine(),modelRunner(base,'reconstruct')])
}

export async function generate(pixels,holes,box,count,variation='natural'){
  const [engine,runner]=await prepareGenerator()
  const {width,height,w,h}=box,x=box.left-box.x,y=box.top-box.y
  if(variation==='natural'&&engine.repeat(pixels,holes,box))return
  const size=Math.max(width,height)
  const view={edge:64,size,x:Math.round((width-size)/2),y:Math.round((height-size)/2)}
  const input=engine.pack(pixels,holes,width,view)
  const rgb=engine.unpack(infer(runner,input),{x,y,w,h},view)
  const scene=sceneMap(runner.output(1),view,width,height)
  scene.variation=variation
  const max=pixels.BYTES_PER_ELEMENT===1?255:65535
  for(let j=0,q=0;j<h;j++)for(let i=0;i<w;i++,q+=3){
    const p=(y+j)*width+x+i
    if(!holes[p])continue
    for(let c=0;c<3;c++)pixels[p*4+c]=Math.round(rgb[q+c]*max)
  }
  guideTexture(pixels,holes,box,count,engine,scene)
}
