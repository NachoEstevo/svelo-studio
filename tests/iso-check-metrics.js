import {aligned,integral,mean,register} from './iso-check-align.js'

function measurements(rgb,n) {
  const area=n*n
  const light=new Float32Array(area),red=new Float32Array(area),blue=new Float32Array(area)
  for(let i=0;i<area;i++) {
    const j=4*i
    light[i]=(rgb[j]+2*rgb[j+1]+rgb[j+2])/4
    red[i]=rgb[j]-light[i]
    blue[i]=rgb[j+2]-light[i]
  }
  const lum=integral(light,n),r=integral(red,n),b=integral(blue,n)
  const dx=new Float32Array(area),dy=new Float32Array(area),level=new Float32Array(area)
  const rx=new Float32Array(area),ry=new Float32Array(area),bx=new Float32Array(area),by=new Float32Array(area)
  for(let y=24;y<n-24;y++)for(let x=24;x<n-24;x++) {
    const i=y*n+x
    dx[i]=mean(lum,n,i+2,1)-mean(lum,n,i-2,1)
    dy[i]=mean(lum,n,i+2*n,1)-mean(lum,n,i-2*n,1)
    rx[i]=mean(r,n,i+2,1)-mean(r,n,i-2,1)
    ry[i]=mean(r,n,i+2*n,1)-mean(r,n,i-2*n,1)
    bx[i]=mean(b,n,i+2,1)-mean(b,n,i-2,1)
    by[i]=mean(b,n,i+2*n,1)-mean(b,n,i-2*n,1)
    level[i]=mean(lum,n,i,3)
    light[i]-=level[i]
    red[i]-=mean(r,n,i,3)
    blue[i]-=mean(b,n,i,3)
  }
  return {light,red,blue,dx,dy,rx,ry,bx,by,level}
}

function empty() {
  return {luma:0,chroma:0,texture:0,edge:0,textureError:0,colorEdge:0}
}

function assess(ref,images,n,sums,samples) {
  const data=measurements(ref,n)
  const modes=images.map(image=>measurements(image,n))
  const {dx,dy,rx,ry,bx,by,light,red,blue,level}=data
  for(let y=24;y<n-24;y++)for(let x=24;x<n-24;x++) {
    const i=y*n+x
    if(level[i]<12||level[i]>242)continue
    const g=dx[i]*dx[i]+dy[i]*dy[i]
    const c=.5*(rx[i]**2+ry[i]**2+bx[i]**2+by[i]**2)
    const flat=g<4&&c<4&&Math.max(Math.abs(light[i]),Math.abs(red[i]),Math.abs(blue[i]))<1.5
    const texture=g<64&&Math.abs(light[i])>=2&&Math.abs(light[i])<12
    const edge=g>=144
    const colorEdge=c>=36
    if(!flat&&!texture&&!edge&&!colorEdge)continue
    if(flat)samples.flat++
    if(texture)samples.texture++
    if(edge)samples.edge++
    if(colorEdge)samples.colorEdge++
    for(let k=0;k<modes.length;k++) {
      const result=sums[k],mode=modes[k]
      if(flat) {
        result.luma+=(mode.light[i]-light[i])**2
        result.chroma+=((mode.red[i]-red[i])**2+(mode.blue[i]-blue[i])**2)*.5
      }
      if(texture) {
        result.texture+=light[i]*mode.light[i]
        result.textureError+=(mode.light[i]-light[i])**2
      }
      if(edge)result.edge+=dx[i]*mode.dx[i]+dy[i]*mode.dy[i]
      if(colorEdge)result.colorEdge+=rx[i]*mode.rx[i]+ry[i]*mode.ry[i]+bx[i]*mode.bx[i]+by[i]*mode.by[i]
    }
  }
}

export function compareModes(reference,modes,n) {
  if(n<96||!reference.length||!modes.length)throw Error('No usable comparison crops.')
  const shifts=register(reference,modes[0],n)
  const samples={flat:0,texture:0,edge:0,colorEdge:0}
  const sums=modes.map(empty)
  for(let i=0;i<shifts.length;i++) {
    const shift=shifts[i]
    if(!shift.accepted)continue
    assess(aligned(reference[i],n,shift),modes.map(list=>list[i]),n,sums,samples)
  }
  const accepted=shifts.filter(s=>s.accepted).length
  if(accepted<3)throw Error('Too few aligned crops to measure this scene.')
  const ratio=(n,a,b)=>n>=1000&&b>0?a/b:null
  const metrics=sums.map(sum=>({
    luma:samples.flat>=1000?Math.sqrt(sum.luma/samples.flat):null,
    chroma:samples.flat>=1000?Math.sqrt(sum.chroma/samples.flat):null,
    texture:ratio(samples.texture,sum.texture,sums[0].texture),
    edge:ratio(samples.edge,sum.edge,sums[0].edge),
    textureError:samples.texture>=1000?Math.sqrt(sum.textureError/samples.texture):null,
    colorEdge:ratio(samples.colorEdge,sum.colorEdge,sums[0].colorEdge),
  }))
  return {accepted,shifts,samples,metrics}
}
