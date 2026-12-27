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
  const rescue=missed>area*.5
  // Preserve a confident foreground hole inside broad context cells.
  // If most sky was missed, allow the context model to fill it instead.
  const floor=rescue?context:upsample(lo)
  const limit=upsample(hi)
  const spill=area>detail.length*.03&&excess>area*.2+detail.length/64
  // A weak contextual hint can support the specialist around narrow
  // gaps. Keep the stricter limit where it spills into the foreground.
  for(let i=0;i<detail.length;i++){
    const ceiling=spill?.45*limit[i]+.55*context[i]:(rescue?1:2)*limit[i]
    const lift=rescue?floor[i]:Math.min(floor[i],3*detail[i])
    const v=Math.max(lift,Math.min(detail[i],ceiling))
    detail[i]=Math.max(0,Math.min(1,(v-.08)/.84))
  }
  return detail
}

// Bilinear interpolation of local RGB-to-alpha fits at the native pixel.
// The guide keeps the contours of narrow features across neighboring cells.
export function refineSky(low,mask,terms,rgba,width,height) {
  const response=(i,r,g,b)=>terms[i]*r+terms[i+1]*g+terms[i+2]*b+terms[i+3]
  const change=(i,j,center)=>Math.abs(response(i,low[j],low[j+1],low[j+2])-center)
  // Where the guide carries little contrast, keep the specialist's edge
  // instead of averaging it across the seven-cell regression window.
  for(let n=0;n<mask.length;n++){
    const i=4*n
    if(!terms[i]&&!terms[i+1]&&!terms[i+2]&&terms[i+3]===mask[n])continue
    const center=response(i,low[i],low[i+1],low[i+2])
    const x=n%edge,y=Math.floor(n/edge)
    const contrast=Math.max(change(i,i-4*Math.min(x,3),center),change(i,i+4*Math.min(edge-1-x,3),center),
      change(i,i-edge*4*Math.min(y,3),center),change(i,i+edge*4*Math.min(edge-1-y,3),center))
    if(contrast>=1/3)continue
    const weight=contrast*3
    for(let k=0;k<3;k++)terms[i+k]*=weight
    terms[i+3]=mask[n]+weight*(terms[i+3]-mask[n])
  }
  for(let y=0;y<height;y++){
    const v=Math.max(0,Math.min(edge-1,(y+.5)*edge/height-.5))
    const top=Math.min(edge-2,Math.floor(v)),dy=v-top
    for(let x=0;x<width;x++){
      const u=Math.max(0,Math.min(edge-1,(x+.5)*edge/width-.5))
      const left=Math.min(edge-2,Math.floor(u)),dx=u-left
      const i=4*(top*edge+left),j=i+4*edge,p=(y*width+x)*4
      const r=rgba[p],g=rgba[p+1],b=rgba[p+2]
      const a=response(i,r,g,b)*(1-dx)+response(i+4,r,g,b)*dx
      const c=response(j,r,g,b)*(1-dx)+response(j+4,r,g,b)*dx
      const coverage=a*(1-dy)+c*dy
      const t=Math.max(0,Math.min(1,(coverage-.125)/.75))
      const level=Math.round(t*t*(3-2*t)*rgba[p+3])
      rgba[p]=rgba[p+1]=rgba[p+2]=level
      rgba[p+3]=255
    }
  }
  return rgba
}
