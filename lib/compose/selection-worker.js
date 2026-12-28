import {wandAlpha} from './selection-filter.js'

self.onmessage=({data:{rgba,width,height,point,tolerance,contiguous}})=>{
  try{
    const alpha=wandAlpha(rgba,width,height,point,tolerance,contiguous)
    rgba.fill(255)
    for(let i=0;i<alpha.length;i++)rgba[4*i+3]=alpha[i]
    self.postMessage({rgba},[rgba.buffer])
  }catch(error){self.postMessage({error:error.message})}
}
