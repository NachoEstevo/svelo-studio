import {patchPins} from '../lib/patch.js'
import {snapWire} from '../lib/wire-snap.js'
import {wireSignal} from '../lib/wire-signal.js'

// Compare three rendered frames in the same color space. The clean frame
// supplies ground truth including the detail outside the injected defects.
export async function measureRepairs(renderer,display,file,wireDetail=true,wireWidth=10,snap=false,offset=.9) {
  const image=await createImageBitmap(file)
  const source=document.createElement('canvas'),copy=document.createElement('canvas')
  const scale=Math.min(1,1280/Math.max(image.width,image.height))
  const w=copy.width=source.width=Math.round(image.width*scale)
  const h=copy.height=source.height=Math.round(image.height*scale)
  const c=source.getContext('2d'),out=copy.getContext('2d',{willReadFrequently:true})
  c.drawImage(image,0,0,w,h)
  image.close()
  function frame(heals) {
    renderer.draw({heals})
    out.drawImage(display,0,0)
    return out.getImageData(0,0,w,h).data
  }
  renderer.setSource(source)
  const clean=frame([])
  const heals=[]
  function add(points,radius) {
    heals.push({...patchPins(points,w,h,radius),enabled:true,mode:'auto',wireDetail,
      radius:1000*radius/Math.min(w,h),opacity:100,feather:22,match:90})
  }
  c.lineCap=c.lineJoin='round'
  c.lineWidth=2.7
  for(let i=0;i<3;i++) {
    const points=[]
    c.strokeStyle=i===1?'#fff':'#050607'
    c.beginPath()
    for(let n=0;n<=80;n++) {
      const t=n/80,x=.04+.92*t,y=.18+i*.309+.054*Math.sin(t*Math.PI*(i?1:2))-.074*t
      if(n)c.lineTo(x*w,y*h)
      else c.moveTo(x*w,y*h)
      // A hand-drawn centerline can miss the wire by a fraction of a pixel.
      points.push([x,y+offset*Math.sin(t*Math.PI*7)/h])
    }
    c.stroke()
    add(points,wireWidth/2)
  }
  for(let i=0;i<5;i++) {
    const x=.15+i*.17,y=.34+(i%2)*.29
    c.fillStyle='#000'
    c.beginPath()
    c.arc(x*w,y*h,2.5,0,Math.PI*2)
    c.fill()
    add([[x,y]],6)
  }
  renderer.setSource(source)
  for(const mark of heals){
    if(snap)Object.assign(mark,snapWire(mark,source))
    mark.wireSignal=wireSignal(mark,source)
  }
  const marked=frame([]),fixed=frame(heals)
  const error=(p,j)=>Math.abs(p[j]-clean[j])+Math.abs(p[j+1]-clean[j+1])+Math.abs(p[j+2]-clean[j+2])
  let before=0,after=0,rest=0
  for(let j=0;j<clean.length;j+=4) {
    const difference=error(marked,j)
    if(difference) {
      before+=difference
      after+=error(fixed,j)
    } else rest+=error(fixed,j)
  }
  return {before,after,rest}
}

export async function bundledRepairs(renderer,display,check) {
  let dirty=0,repair=0,all=0,wins=0
  for(const name of [1,2,3,4,5,6,7,8,'portrait']) {
    const file=await fetch('../assets/photos/'+name+'.jpg').then(r=>r.blob())
    const {before,after,rest}=await measureRepairs(renderer,display,file)
    dirty+=before
    repair+=after
    all+=after+rest
    if(after+rest<before)wins++
  }
  const percent=value=>(100*(1-value/dirty)).toFixed(1)+'%'
  check('Nine bundled photos, RGB error reduced by '+percent(repair)+' on marks and '+percent(all)+' over the full frames',
    wins===9 && repair<.2*dirty && all<.35*dirty)
}

// A real Tokyo night scene has thin cables in front of the neon signs.
// These paths were traced by hand in the bundled 2560 × 1707 photograph.
// There is no clean reference here. Measure local contrast along each line.
export async function tokyoWires(renderer,display,check,checkSnap=false,checkFind) {
  const image=await createImageBitmap(await fetch('../assets/photos/5.jpg').then(r=>r.blob()))
  const {width:w,height:h}=image
  renderer.setSource(image)
  const wires=[
    [[1100,461.5],[1280,468.5],[1580,477.5],[1760,482.5],[2000,487.5],[2240,491.2],[2559,494.5]],
    [[1100,485.5],[1280,493.5],[1580,505.2],[1760,509.5],[2000,515.5],[2240,519.5],[2559,522.9]],
    [[1100,497.5],[1280,506.5],[1580,518.5],[1760,524.5],[2000,530.5],[2240,534.5],[2559,538.2]],
  ]
  const heals=wires.map(points=>({
    ...patchPins(points.map(([x,y])=>[x/w,y/h]),w,h,4),mode:'auto',wireDetail:true,
    radius:4000/h,feather:22,opacity:100,match:90,enabled:true,
  }))
  for(const mark of heals)mark.wireSignal=wireSignal(mark,image)
  const copy=document.createElement('canvas')
  copy.width=w
  copy.height=180
  const c=copy.getContext('2d',{willReadFrequently:true})
  function contrast(heals) {
    renderer.draw({heals})
    c.drawImage(display,0,-400)
    const {data}=c.getImageData(0,0,w,copy.height)
    function light(x,y) {
      const i=((y-400)*w+x)*4
      return (data[i]+2*data[i+1]+data[i+2])/4
    }
    return wires.map(points=>{
      let sum=0,count=0
      for(let i=1;i<points.length;i++){
        const [x0,y0]=points[i-1],[x1,y1]=points[i]
        for(let x=x0;x<x1;x++){
          const y=Math.floor(y0+(x-x0)/(x1-x0)*(y1-y0))
          const center=.5*(light(x,y)+light(x,y+1))
          const adjacent=.5*(light(x,y-4)+light(x,y+5))
          sum+=Math.max(0,adjacent-center)
          count++
        }
      }
      return sum/count
    })
  }
  const before=contrast([]),after=contrast(heals)
  const format=values=>values.map(v=>v.toFixed(1)).join(', ')
  check('Tokyo wire contrast fell from '+format(before)+' to '+format(after),
    before.every((v,i)=>v>20 && after[i]<v*.25))
  if(checkSnap){
    check('Centered Tokyo traces stay unchanged',heals.every(mark=>!snapWire(mark,image)))
    for(const dy of [-2,2]){
      const shifted=heals.map(mark=>({...mark,path:mark.path.map(([x,y])=>[x,y+dy/h])}))
      const snapped=shifted.map(mark=>({...mark,...snapWire(mark,image)}))
      for(const mark of [...shifted,...snapped])mark.wireSignal=wireSignal(mark,image)
      const plain=contrast(shifted),fixed=contrast(snapped)
      const errors=snapped.map((mark,i)=>traceError(mark.path,wires[i],w,h))
      check('Tokyo '+dy+' px, mean distance from hand traces '+format(errors)+' px',
        errors.every(e=>e<.65))
      check('Tokyo '+dy+' px, local contrast '+format(plain)+' → '+format(fixed),
        fixed.every((v,i)=>v<plain[i]))
    }
  }
  if(checkFind)await checkFind(image,wires,contrast,before)
  image.close()
}

// The Tokyo traces run left to right. Compare interpolated centers at
// common columns so adding vertices cannot change the weighting.
function traceError(path,wire,w,h){
  const points=path.map(([x,y])=>[x*w,y*h])
  function yAt(line,x){
    const i=line.findIndex(([u])=>u>x)
    const [a,b]=line[i-1],[u,v]=line[i]
    return b+(v-b)*(x-a)/(u-a)
  }
  let sum=0,count=0
  const end=Math.min(points.at(-1)[0],wire.at(-1)[0])
  for(let x=Math.max(points[0][0],wire[0][0])+1;x<end;x++){
    sum+=Math.abs(yAt(points,x)-yAt(wire,x))
    count++
  }
  return sum/count
}
