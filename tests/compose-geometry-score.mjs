// Return a scorer for a fixed set of reference edges, shared by all fills.
// RGBA offsets in inside and the binary alpha come from the shifted hole.
// A qualifying edge may continue into visible context, but both endpoints
// of every scored contrast must be hidden. Never sample the generated image
// when deciding which direction or pixels to evaluate.
export function lineScorer({width,height,data},alpha,inside){
  const luma=(pixels,i)=>(pixels[i]+2*pixels[i+1]+pixels[i+2])/4
  const directions=Array.from({length:12},(_,k)=>{
    const angle=k*Math.PI/12,c=Math.cos(angle),s=Math.sin(angle)
    const offset=(u,v)=>4*(Math.round(u*c-v*s)+width*Math.round(u*s+v*c))
    return {
      normal:offset(2,0),
      along:[-6,-3,3,6].map(v=>[offset(-2,v),offset(2,v)])
    }
  })
  const edges=[]
  let total=0
  for(const i of inside){
    const x=i/4%width,y=Math.floor(i/(4*width))
    if(Math.min(x,y,width-1-x,height-1-y)<7)continue
    let best=0,step=0,expected=0
    for(const {normal,along} of directions){
      if(!alpha[i-normal+3]||!alpha[i+normal+3])continue
      const gradient=luma(data,i+normal)-luma(data,i-normal)
      const strength=Math.abs(gradient)
      if(strength<24)continue
      // Reject ramps and off-center responses. Keep one side of a plateau.
      const mid=luma(data,i)
      if(strength<=Math.abs(mid-luma(data,i-2*normal))||
         strength<Math.abs(luma(data,i+2*normal)-mid))continue
      const sign=Math.sign(gradient)
      let support=strength
      for(const [a,b] of along){
        support=Math.min(support,sign*(luma(data,i+b)-luma(data,i+a)))
      }
      if(support<Math.max(12,.35*strength))continue
      // Prefer directions that keep the edge across the entire 12 px run.
      if(strength+support>best){
        best=strength+support
        step=normal
        expected=gradient
      }
    }
    if(!step)continue
    edges.push([i-step,i+step,expected])
    total+=Math.abs(expected)
  }
  const n=edges.length
  return pixels=>{
    if(!n)return {n,reference:null,error:null}
    let sum=0
    for(const [a,b,expected] of edges)sum+=Math.abs(luma(pixels,b)-luma(pixels,a)-expected)
    return {n,reference:total/n,error:sum/n}
  }
}
