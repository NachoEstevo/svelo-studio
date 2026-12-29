// Google DeepLab EdgeTPU S. Its final 32 × 32 convolution carries 32 signed
// int8 scores per cell. Softmax cancels the common zero point of 62.
// The bundled graph uses one-based ADE20K IDs. Class 1 is wall, so
// keep it separate from buildings to avoid selecting indoor backgrounds.
export const sceneLabels={sky:[3],water:[22,27],vegetation:[5,10,18],buildings:[2],mountains:[17]}

const cells=32,edge=256
const exp=Float32Array.from({length:256},(_,i)=>Math.exp((i-128)*.22272053))

export function sceneLogits(runner,rgba) {
  const input=runner.input()
  if(input.length!==512*512*3||rgba.length!==512*512*4)throw Error('Invalid landscape input size.')
  for(let i=0,j=0;i<rgba.length;i+=4){
    input[j++]=rgba[i]-128
    input[j++]=rgba[i+1]-128
    input[j++]=rgba[i+2]-128
  }
  return runner.infer()
}

export function sceneScores(runner,rgba,labels) {
  return sceneProbabilities(sceneLogits(runner,rgba),labels)
}

export function sceneProbabilities(scores,labels=[3]) {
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
  // A wire or distant bird can disappear entirely from the 256 px input.
  // Estimate local sky brightness from adjacent confident pixels so a
  // single bright speck cannot cut holes in the surrounding mask.
  const side=Math.max(3,Math.round(Math.max(width,height)/40))
  const cols=Math.ceil(width/side),rows=Math.ceil(height/side)
  const peaks=new Uint8Array(cols*rows),shadows=new Float32Array(cols*rows)
  let sum=0,count=0,detected=0
  for(let y=0;y<height;y++){
    const row=Math.floor(y/side)*cols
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
      // Keep coverage, luma and the brightest channel in the worker's
      // existing pixel buffer until all the neighboring cells are ready.
      const light=(r+2*g+b)>>2,cell=row+Math.floor(x/side)
      const brightest=Math.max(r,g,b)
      if(brightest<42&&rgba[p+3]>127)shadows[cell]++
      if(level>127)detected++
      rgba[p]=level
      rgba[p+1]=light
      rgba[p+2]=brightest
      rgba[p+3]=255
      if(level>155){
        count++
        sum+=light
        const prev=x&&rgba[p-4]>155?rgba[p-3]:0
        const above=y&&rgba[p-4*width]>155?rgba[p-4*width+1]:0
        peaks[cell]=Math.max(peaks[cell],Math.min(light,Math.max(prev,above)))
      }
    }
  }
  // A night sky can itself be almost black. Leave those masks intact.
  if(count&&sum>=65*count){
    protectSilhouettes(rgba,width,height,{side,cols,rows,peaks,shadows})
  }
  for(let p=0;p<rgba.length;p+=4)rgba[p+1]=rgba[p+2]=rgba[p]
  return {mask:rgba,detected}
}

function protectSilhouettes(rgba,width,height,{side,cols,rows,peaks,shadows}) {
  // Carry light across a canopy wider than one cell. Losing 24 levels
  // per step keeps the estimate local even near a clipped highlight.
  for(let i=0;i<peaks.length;i++){
    if(i%cols)peaks[i]=Math.max(peaks[i],peaks[i-1]-24)
    if(i>=cols)peaks[i]=Math.max(peaks[i],peaks[i-cols]-24)
    shadows[i]=Math.min(1,shadows[i]/(.4*side*side))
  }
  for(let i=peaks.length-1;i>=0;i--){
    if((i+1)%cols)peaks[i]=Math.max(peaks[i],peaks[i+1]-24)
    if(i+cols<peaks.length)peaks[i]=Math.max(peaks[i],peaks[i+cols]-24)
  }
  for(let y=0;y<height;y++){
    const v=Math.max(0,Math.min(rows-1,(y+.5)/side-.5))
    const top=Math.floor(v),dy=v-top,j=top*cols,k=Math.min(top+1,rows-1)*cols
    for(let x=0,p=y*width*4;x<width;x++,p+=4){
      const light=rgba[p+1],brightest=rgba[p+2]
      if(!rgba[p]||brightest>=115)continue
      const u=Math.max(0,Math.min(cols-1,(x+.5)/side-.5))
      const left=Math.floor(u),dx=u-left,right=Math.min(left+1,cols-1)
      const a=peaks[j+left]*(1-dx)+peaks[j+right]*dx
      const b=peaks[k+left]*(1-dx)+peaks[k+right]*dx
      const sky=a*(1-dy)+b*dy
      if(sky<=light+38)continue
      // Thin silhouettes need deep shadows. In a dense canopy protect
      // lighter needles too. This keeps more of a dark storm cloud.
      const c=shadows[j+left]*(1-dx)+shadows[j+right]*dx
      const d=shadows[k+left]*(1-dx)+shadows[k+right]*dx
      const limit=80+35*(c*(1-dy)+d*dy)
      const t=Math.min(1,(limit-brightest)/35,(sky-light-38)/61,(.7*sky-light)/(.34*sky))
      if(t>0)rgba[p]=Math.round(rgba[p]*(1-t*t*(3-2*t)))
    }
  }
}
