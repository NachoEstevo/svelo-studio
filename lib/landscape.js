// Google DeepLab EdgeTPU S. Its final 32 × 32 convolution carries 32 signed
// int8 scores per cell. Softmax cancels the common zero point of 62.
const cells=32,edge=256
const exp=Float32Array.from({length:256},(_,i)=>Math.exp((i-128)*.22272053))

export function sceneScores(runner,rgba,labels=[3]) {
  const input=runner.input()
  if(input.length!==512*512*3||rgba.length!==512*512*4)throw Error('Invalid landscape input size.')
  for(let i=0,j=0;i<rgba.length;i+=4){
    input[j++]=rgba[i]-128
    input[j++]=rgba[i+1]-128
    input[j++]=rgba[i+2]-128
  }
  const scores=runner.infer()
  if(scores.length!==cells*cells*32)throw Error('Invalid landscape output size.')
  const map=new Float32Array(cells*cells)
  for(let i=0,n=0;i<scores.length;i+=32,n++){
    let sum=0,mass=0
    for(let k=0;k<32;k++)sum+=exp[scores[i+k]+128]
    for(const k of labels)mass+=exp[scores[i+k]+128]
    map[n]=mass/sum
  }
  return map
}

function bounds(map) {
  const lo=new Float32Array(map.length),hi=new Float32Array(map.length)
  for(let y=0;y<cells;y++)for(let x=0;x<cells;x++){
    let a=1,b=0
    for(let j=Math.max(0,y-1);j<=Math.min(cells-1,y+1);j++){
      for(let i=Math.max(0,x-1);i<=Math.min(cells-1,x+1);i++){
        const v=map[j*cells+i]
        a=Math.min(a,v)
        b=Math.max(b,v)
      }
    }
    lo[y*cells+x]=a
    hi[y*cells+x]=b
  }
  return {lo,hi}
}

export function upsample(map) {
  const out=new Float32Array(edge*edge)
  const pos=i=>Math.min(cells-1,Math.max(0,(i+.5)*cells/edge-.5))
  for(let y=0;y<edge;y++){
    const v=pos(y),j=Math.floor(v),dy=v-j
    for(let x=0;x<edge;x++){
      const u=pos(x),i=Math.floor(u),dx=u-i
      const t=j*cells,b=Math.min(j+1,cells-1)*cells
      const k=Math.min(i+1,cells-1)
      const top=map[t+i]*(1-dx)+map[t+k]*dx
      const bottom=map[b+i]*(1-dx)+map[b+k]*dx
      out[y*edge+x]=top*(1-dy)+bottom*dy
    }
  }
  return out
}

// The specialist owns the fine outline. Outside the ambiguous band, use
// the wider scene to reject lookalikes such as snow or reflected light.
// Relax the lower bound when the specialist misses most of an open sky.
export function alignSky(detail,scene) {
  const {lo,hi}=bounds(scene)
  const context=upsample(scene)
  let missed=0,excess=0,area=0
  for(let i=0;i<detail.length;i++){
    if(context[i]>.5){
      area++
      if(detail[i]<.5)missed++
    }else if(detail[i]>.5)excess++
  }
  const floor=missed>area*.5?context:upsample(lo)
  const limit=upsample(hi)
  const spill=area>detail.length*.03&&excess>area*.2+detail.length/64
  for(let i=0;i<detail.length;i++){
    const ceiling=spill?.45*limit[i]+.55*context[i]:limit[i]
    const v=Math.max(floor[i],Math.min(detail[i],ceiling))
    detail[i]=Math.max(0,Math.min(1,(v-.08)/.84))
  }
  return detail
}
