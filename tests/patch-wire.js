import {patchPins} from '../lib/patch.js'
import {wireSignal} from '../lib/wire-signal.js'

// Fixed RGB offsets keep the wire faint on both dark and bright surfaces.
// The trace follows the mark with a subpixel wobble. Alternate smooth
// curves and tight corners to exercise the ends of adjoining segments.
function crossPhoto(frame) {
  const {data,width:w,height:h}=frame
  const radius=1.7
  const heals=[],centers=[]
  for(let i=0;i<8;i++) {
    const sign=i%2?1:-1
    const row=x=>{
      const wave=Math.sin(3*Math.PI*x/w+i)
      const shape=i%2?Math.abs(wave)-.5:wave
      return h*((i+.5)/8+.036*shape+sign*.03*(x/w-.5))
    }
    const points=[]
    for(let j=0;j<=112;j++) {
      const x=w*(.05+.9*j/112)
      points.push([x/w,(row(x)+.48*Math.sin(2*Math.PI*j/11))/h])
    }
    heals.push({...patchPins(points,w,h,radius),mode:'auto',radius:1000*radius/Math.min(w,h),
      feather:22,opacity:100,match:85,enabled:true})
    for(let x=Math.ceil(.05*w);x<.95*w;x++) {
      const y=row(x+.5),normal=Math.hypot(1,row(x+1)-row(x))
      for(let v=Math.floor(y-2);v<=y+2;v++) {
        if(v<3||v>=h-3)continue
        const alpha=Math.min(1,.5+1.45/2-Math.abs(v+.5-y)/normal)
        if(alpha<=0)continue
        const p=4*(v*w+x)
        for(let j=p;j<p+3;j++)data[j]+=Math.round(sign*14*alpha)
        if(alpha>.5)centers.push(p)
      }
    }
  }
  return {heals,centers}
}

const difference=(pixels,p,reference,q=p)=>(Math.abs(pixels[p]-reference[q])+
  Math.abs(pixels[p+1]-reference[q+1])+Math.abs(pixels[p+2]-reference[q+2]))/3

export async function measureWireDetail(renderer,display,photo,check) {
  const image=await createImageBitmap(photo)
  const source=document.createElement('canvas')
  const scale=Math.min(1,1000/Math.max(image.width,image.height))
  const w=source.width=Math.round(image.width*scale),h=source.height=Math.round(image.height*scale)
  const ctx=source.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0,w,h)
  image.close()
  const copy=document.createElement('canvas')
  copy.width=w
  copy.height=h
  const out=copy.getContext('2d',{willReadFrequently:true})
  function draw(heals) {
    renderer.draw({heals})
    out.drawImage(display,0,0)
    return out.getImageData(0,0,w,h).data
  }
  renderer.setSource(source)
  const clean=draw([])
  const frame=ctx.getImageData(0,0,w,h)
  const {heals,centers}=crossPhoto(frame)
  ctx.putImageData(frame,0,0)
  renderer.setSource(source)
  const marked=draw([]),legacy=draw(heals)
  const detail=heals.map(s=>({...s,wireDetail:true}))
  const local=draw(detail)
  const measured=detail.map(s=>({...s,wireSignal:wireSignal(s,source)}))
  const current=draw(measured)
  if(check) {
    check('Sparse canvas samples agree with the original pixels',measured.some(s=>s.wireSignal) &&
      measured.every(s=>JSON.stringify(s.wireSignal)===JSON.stringify(wireSignal(s,frame))))
    // The texture cache must notice changes to the signal alone.
    const previous=draw(detail)
    check('Local-only Auto is identical after clearing the signal',local.every((v,i)=>v===previous[i]))
    const back=draw(heals.map(s=>({...s,wireDetail:false})))
    check('Legacy Auto is identical after switching back',legacy.every((v,i)=>v===back[i]))
    for(const mode of ['heal','clone']) {
      const manual=heals.map(s=>({...s,mode}))
      const a=draw(manual),b=draw(manual.map(s=>({...s,wireDetail:true,wireSignal:[1,.06,.05]})))
      check(mode+' is independent of the Auto wire profile',a.every((v,i)=>v===b[i]))
    }
    const x=Math.floor(w*.47),y=Math.floor(h*.3),radius=4
    const path=[[.1,y/h],[x/w,y/h],[x/w,.9]]
    const corner={...heals[0],...patchPins(path,w,h,radius),radius:1000*radius/Math.min(w,h)}
    const a=draw([corner]),b=draw([{...corner,wireDetail:true,wireSignal:[1,.06,.05]}])
    let painted=0,different=0
    for(let j=y-radius;j<y+radius;j++)for(let i=x-radius;i<x+radius;i++) {
      const p=4*(j*w+i)
      if(difference(a,p,marked)>1)painted++
      if(difference(a,p,b))different++
    }
    check('A right-angle bend falls back to strips across the stroke',painted>10&&!different)
  }
  const totals={}
  for(const p of centers) {
    const contrast=difference(clean,p-12*w,clean,p+12*w)
    const group=contrast<6?'smooth':contrast>35?'edge':'texture'
    const row=totals[group]??={count:0,before:0,legacy:0,local:0,current:0}
    row.count++
    row.before+=difference(marked,p,clean)
    row.legacy+=difference(legacy,p,clean)
    row.local+=difference(local,p,clean)
    row.current+=difference(current,p,clean)
  }
  return totals
}

export async function checkWireDetail(renderer,display,check) {
  const p3=document.createElement('canvas')
  p3.width=256
  p3.height=64
  p3.p3=true
  const paint=p3.getContext('2d',{colorSpace:'display-p3',willReadFrequently:true})
  if(paint?.getContextAttributes?.().colorSpace==='display-p3') {
    paint.fillStyle='color(display-p3 .92 .23 .12)'
    paint.fillRect(0,0,256,64)
    paint.fillStyle='color(display-p3 .88 .19 .08)'
    paint.fillRect(0,32,256,1)
    const mark={mode:'auto',wireDetail:true,path:[[.05,32.5/64],[.95,32.5/64]],radius:2000/64}
    const expected=wireSignal(mark,paint.getImageData(0,0,256,64,{colorSpace:'display-p3'}))
    const measured=wireSignal(mark,p3)
    check('Sparse samples retain out-of-sRGB channel values in Display P3',
      expected && measured && measured.every((v,i)=>Math.abs(v-expected[i])<.005))
    paint.clearRect(0,0,192,64)
    check('Transparent regions cannot reuse samples from the previous image',!wireSignal(mark,p3))
  }
  const totals={}
  for(const name of [1,4,5,'portrait']) {
    const file=await fetch('../assets/photos/'+name+'.jpg').then(r=>r.blob())
    const result=await measureWireDetail(renderer,display,file,name===5?check:null)
    for(const [group,row] of Object.entries(result)) {
      const bucket=totals[group]??={count:0,before:0,legacy:0,local:0,current:0}
      for(const key of Object.keys(row))bucket[key]+=row[key]
    }
  }
  for(const group of ['smooth','texture','edge']) {
    const {count,before,legacy,local,current}=totals[group]
    const mean=sum=>(sum/count).toFixed(2)
    check('Faint wires on '+group+' areas, mean RGB error '+mean(local)+' → '+mean(current)+
      ' (marked '+mean(before)+')',count>200 && current<legacy*.93 && current<local && current<before)
  }
}
