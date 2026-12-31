// Measure axis-aligned texture that continues for six pixels without
// changing polarity. Compare local strength against the unobscured photo
// separately by direction. Report alongside texture and color error since
// a featureless fill could match a low score on unstructured noise.
export function streakScorer({width,data},alpha,inside){
  const luma=(a,i)=>(a[i]+2*a[i+1]+a[i+2])/4
  const columns=Math.ceil(width/16),pairs=[]
  function strength(a,i,step,cross){
    const d=luma(a,i)-luma(a,i+cross)
    let v=Math.abs(d)
    for(let j=1;j<6&&v>0;j++){
      const p=i+j*step,g=luma(a,p)-luma(a,p+cross)
      if(g*d<=0)return 0
      v=Math.min(v,Math.abs(g))
    }
    return v
  }
  for(const i of inside)for(const vertical of [0,1]){
    const p=i>>2
    if(p%width+(vertical?1:5)>=width)continue
    const step=vertical?4*width:4,cross=vertical?4:4*width
    let j=0
    while(j<6&&alpha[i+j*step+3]&&alpha[i+j*step+cross+3])j++
    if(j!==6)continue
    const cell=2*(Math.floor(p/(16*width))*columns+((p%width)>>4))+vertical
    pairs.push({i,step,cross,cell,reference:strength(data,i,step,cross)})
  }
  return frame=>{
    if(!pairs.length)return {n:0,error:null}
    const cells=new Float64Array(2*columns*Math.ceil(alpha.length/(64*width)))
    for(const {i,step,cross,cell,reference} of pairs)
      cells[cell]+=strength(frame,i,step,cross)-reference
    return {n:pairs.length,error:cells.reduce((s,d)=>s+Math.abs(d),0)/pairs.length}
  }
}
