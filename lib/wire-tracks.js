// Each seed starts on a measured peak. Blood follows it through short
// interruptions and fits full and partial spans to recover the centerline.
export function tracks(wasm,span,cross,vertical,rgba,ptr){
  const count=span>>2
  const length=3*count*cross
  // Copy out the seeds once. All subsequent calls reuse their workspace.
  const buffer=ptr+4*length
  const slots=Math.ceil(count/10)*cross*5
  const size=wasm.wire_seeds(ptr,length,cross,vertical,buffer,slots)
  if(size<0)throw Error('Invalid wire samples.')
  if(!size)return []
  const data=new Float32Array(wasm.memory.buffer,buffer,slots)
  const seeds=[]
  for(let k=0;k<5*size;k+=5)
    seeds.push({x:data[k],y:data[k+1],sign:data[k+2],slope:data[k+3],score:data[k+4]})
  const occupied=new Uint8Array(count*cross)
  const output=[]

  function candidate(k){
    let [y,m,c,first,last,width,deviation,residual,contrast,coverage]=data.subarray(k,k+10)
    if(Math.abs(c)>.008||Math.abs(m+c*(first+last))>(vertical?3.98:4.2))return
    const across=last-first>.82*count&&(first<=5||last>=count-6)
    const consistent=width<2.2&&deviation<=.46&&residual<.14
    if(contrast<9||deviation>.6||width>4.65||residual>.25)return
    if(!across&&(coverage<(consistent ? .47 : .66)||residual>.175||deviation>.48))return
    if(across&&coverage<(consistent ? .36 : .48))return
    if(first<count*.09)first=0
    if(last>count*.91)last=count-1
    const at=u=>y+u*(m+u*c)
    const score=(last-first+1)*Math.sqrt(coverage*contrast/width)/(1+residual*4+deviation)
    return {score,first,last,at,params:[y,m,c,width],coverage,residual}
  }
  function build({at,score,params},first,last){
    const [,m,c,width]=params
    const path=[]
    for(let u=first;;u=Math.min(u+6,last)){
      const along=u===first&&first<=2?0:u===last&&last>=count-3?1:(4*u+2.5)/span
      const v=at((along*span-2.5)/4)
      if(v<0||v>=cross-.5)return
      const point=[along,(v+.5)/cross]
      path.push(vertical?point.reverse():point)
      if(u===last)break
    }
    const radius=Math.max(1.1,Math.min(5,.50+width*.56/Math.hypot(1,(m+c*(first+last))/4)))
    return {path,radius,score}
  }
  const pending=[]
  for(const {x,y,slope,sign} of seeds.sort((a,b)=>b.score-a.score).slice(0,360)){
    const n=wasm.wire_trace(ptr,length,cross,x,y,slope,sign,buffer,slots)
    if(n<0)throw Error('Invalid wire path.')
    for(let i=0;i<10*n;i+=10){
      const line=candidate(i)
      if(line)pending.push(line)
    }
  }
  // Compare full spans before reserving pixels. A short segment found
  // first could otherwise suppress a longer fit through foliage.
  pending.sort((a,b)=>b.score-a.score)
  for(const proposal of pending){
    const {at,params,coverage,residual}=proposal
    let {first,last}=proposal
    let overlap=0
    for(let u=first;u<=last;u++)if(occupied[u*cross+Math.round(at(u))])overlap++
    if(overlap>.2*(last-first+1))continue
    if(!wasm.wire_profile(rgba,4*span*cross,cross,vertical,first,last,...params,buffer,slots))continue
    const full=last-first>count*.88
    const [w,opacity,level,err,rmse,strength,agree]=data.subarray(0,7)
    // When the fitted contrast is weak, both banks must independently
    // support the trace. Partial spans need tighter geometric agreement.
    const clear=agree>.72&&Math.abs(strength)>.44&&rmse<22
    const precise=err<.53&&rmse<18&&Math.abs(w-params[3])<.62
    const faint=full&&((err<.28&&agree>.6)||(err<.63&&rmse<9))
    if(!clear&&!precise&&!faint)continue
    if(agree<.57&&err>.38&&rmse>10&&coverage<.56)continue
    if(!full&&(residual>.135||!clear&&(err>.41||rmse>15)))continue
    if(w>params[3]+.47&&err>.16)continue
    // Extend to the frame only if the additional samples agree on
    // appearance and width as well as position.
    if(!full&&err<.48){
      if(wasm.wire_profile(rgba,4*span*cross,cross,vertical,0,count-1,...params,buffer,slots)&&
         data[3]<Math.min(err+.075,.5)&&Math.abs(data[0]-w)<.14&&Math.abs(data[2]-level)<.1){
        first=0
        last=count-1
      }
    }
    const line=build(proposal,first,last)
    if(!line)continue
    if(err<.55&&rmse<18&&w<=2.05&&opacity>.35){
      line.signal=[Math.min(1,(.62-err)*3,(23-rmse)/9),level,opacity,w]
    }
    for(let u=first;u<=last;u++){
      const i=u*cross+Math.round(at(u))
      occupied.fill(1,Math.max(0,i-2),i+3)
    }
    output.push(line)
    if(output.length>=12)break
    if(!proposal.neighbor&&last-first>count*.72){
      // Append one generation of companions for independent verification.
      const [base,m,c]=params
      const n=wasm.wire_neighbors(ptr,length,cross,base,m,c,Math.sign(strength),buffer,slots)
      if(n<0)throw Error('Invalid wire offset.')
      for(let k=0;k<10*n;k+=10){
        const neighbor=candidate(k)
        if(neighbor)pending.push({...neighbor,neighbor:true})
      }
    }
  }
  return output
}
