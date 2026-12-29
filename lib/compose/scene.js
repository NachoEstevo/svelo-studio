// The context output shares the RGB pass. Each 4 × 4 block of the 64 px
// model input has logits for open surfaces, architecture, objects and foliage.
export function sceneMap(logits,{x,y,size},width,height){
  if(logits.length!==16*16*4)throw Error('Invalid reconstruction context.')
  const labels=new Uint8Array(256),affinity=new Float32Array(1024)
  const prob=new Float32Array(1024)
  for(let p=0;p<256;p++){
    const i=4*p
    let best=0,total=0
    for(let j=1;j<4;j++)if(logits[i+j]>logits[i+best])best=j
    for(let j=0;j<4;j++){
      const v=Math.exp(logits[i+j]-logits[i+best])
      prob[i+j]=v
      total+=v
    }
    let runnerUp=0
    for(let j=0;j<4;j++){
      if(j!==best)runnerUp=Math.max(runnerUp,prob[i+j])
      // The difference from the winning probability is zero for a tie.
      // Uncertain regions barely influence the photometric match.
      affinity[i+j]=1+2*(1-prob[i+j])/total
      prob[i+j]/=total
    }
    // Class 4 is neutral. A close race should not penalize a good donor
    // merely because its argmax came first in the output tensor.
    labels[p]=(1-runnerUp)/total<.05||total>2.5 ? 4 : best
  }
  // Undo the same centered square and pixel-center mapping as Blood, also
  // for rectangular crops near the frame boundary.
  const row=new Int32Array(height),col=new Int32Array(width)
  for(let j=0;j<height;j++)row[j]=16*Math.floor((j+.5-y)*16/size)
  for(let i=0;i<width;i++)col[i]=Math.floor((i+.5-x)*16/size)
  return {labels,affinity,prob,row,col}
}
