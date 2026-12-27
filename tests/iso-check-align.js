// All offsets express where to read the reference for a pixel in the noisy crop.
export function median(values) {
  const sorted=values.slice().sort((a,b)=>a-b)
  if(!sorted.length)throw Error('No valid samples.')
  const i=Math.floor(sorted.length/2)
  return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2
}

export function integral(data,n) {
  const out=new Float64Array(n*n)
  for(let y=0;y<n;y++) {
    let line=0
    for(let x=0;x<n;x++) {
      const i=y*n+x
      line+=data[i]
      out[i]=line+(y?out[i-n]:0)
    }
  }
  return out
}

export function mean(table,n,i,r) {
  const end=i+r*n, begin=i-(r+1)*n
  return (table[end+r]-table[end-r-1]-table[begin+r]+table[begin-r-1])/(2*r+1)**2
}

function registrationGuide(pixels,n) {
  const data=new Float32Array(n*n)
  for(let i=0;i<data.length;i++)data[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4
  const table=integral(data,n)
  for(let y=9;y<n-9;y++)for(let x=9;x<n-9;x++) {
    const i=y*n+x
    data[i]=mean(table,n,i,2)-mean(table,n,i,8)
  }
  return data
}

export function estimateShift(reference,off,n) {
  const a=registrationGuide(reference,n),b=registrationGuide(off,n)
  function similarity(dx,dy) {
    let aa=0,ab=0,bb=0
    for(let y=24;y<n-24;y+=4)for(let x=24;x<n-24;x+=4) {
      const i=y*n+x
      const u=a[i+dx+n*dy],v=b[i]
      aa+=u*u
      ab+=u*v
      bb+=v*v
    }
    return ab/Math.max(1e-9,Math.sqrt(aa*bb))
  }
  let x=0,y=0,score=-1
  function search(left,top,r,step) {
    for(let j=top-r;j<=top+r;j+=step)for(let i=left-r;i<=left+r;i+=step) {
      const value=similarity(i,j)
      if(value>score){x=i;y=j;score=value}
    }
  }
  search(0,0,12,2)
  search(x,y,1,1)
  // A rotated texture couples horizontal and vertical displacement.
  // Fit both coordinates from the local 2-D correlation surface.
  const left=similarity(x-1,y),right=similarity(x+1,y)
  const top=similarity(x,y-1),bottom=similarity(x,y+1)
  const xx=2*score-left-right,yy=2*score-top-bottom
  const xy=(similarity(x+1,y-1)+similarity(x-1,y+1)-similarity(x+1,y+1)-similarity(x-1,y-1))/4
  const det=xx*yy-xy*xy
  if(det<=1e-10||xx<=0||yy<=0)return {x,y,score}
  const cap=v=>Math.max(-.75,Math.min(.75,v/(2*det)))
  return {x:x+cap((right-left)*yy-(bottom-top)*xy),y:y+cap((bottom-top)*xx-(right-left)*xy),score}
}

export function register(reference,off,n) {
  const shifts=reference.map((patch,i)=>estimateShift(patch,off[i],n))
  const reliable=shifts.filter(({x,y,score})=>score>=.75&&Math.max(Math.abs(x),Math.abs(y))<12)
  if(reliable.length<3)throw Error('Fewer than three crops align confidently.')
  const x=median(reliable.map(v=>v.x)), y=median(reliable.map(v=>v.y))
  return shifts.map(shift=>{
    const distance=Math.hypot(shift.x-x,shift.y-y)
    return {...shift,accepted:shift.score>=.55&&distance<2}
  })
}

// Catmull-Rom reconstruction keeps all actual high-ISO samples unchanged.
function weights(t) {
  return [-.5*t*(1-t)**2,1-2.5*t*t+1.5*t**3,.5*t+2*t*t-1.5*t**3,-.5*t*t*(1-t)]
}

export function aligned(reference,n,{x,y}) {
  const result=new Float32Array(reference.length)
  const ix=Math.floor(x),iy=Math.floor(y)
  const wx=weights(x-ix),wy=weights(y-iy)
  for(let row=16;row<n-16;row++)for(let col=16;col<n-16;col++) {
    const start=((row+iy-1)*n+col+ix-1)*4
    const target=(row*n+col)*4
    for(let c=0;c<3;c++) {
      let value=0
      for(let j=0;j<4;j++) {
        const p=start+j*n*4+c
        value+=wy[j]*(wx[0]*reference[p]+wx[1]*reference[p+4]+wx[2]*reference[p+8]+wx[3]*reference[p+12])
      }
      result[target+c]=value
    }
  }
  return result
}
