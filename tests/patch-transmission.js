import {patchPins} from '../lib/patch.js'
import {wireSignal} from '../lib/wire-signal.js'

const opacities=[.1,.25,.55,1],widths=[.95,1.65,2.8]
const error=(a,i,b,j=i)=>(Math.abs(a[i]-b[j])+Math.abs(a[i+1]-b[j+1])+Math.abs(a[i+2]-b[j+2]))/3

// Each disposable test frame has 12 wires. Alternate the foreground so
// every opacity and diameter gets both light and dark marks across frames.
function measure(renderer,display,source,index,totals) {
  const {width:w,height:h,raw16,scene}=source
  const ctx=!raw16 && source.getContext('2d')
  const frame=ctx && ctx.getImageData(0,0,w,h)
  const data=raw16||frame.data,gl=display.getContext('webgl2')
  function draw(heals) {
    renderer.draw({heals})
    const pixels=new Uint8Array(w*h*4)
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    return pixels
  }
  renderer.setSource(source)
  const clean=draw([]),heals=[],cores=[]
  for(let i=0;i<12;i++) {
    const opacity=opacities[(i+index)%4],width=widths[(i+Math.floor(index/4))%3]
    const bright=(Math.floor(index/2)+i)%2===1
    const rgb=bright?[247,248,244]:[8,10,13]
    if(raw16)rgb.fill((bright ? .90 : .002)*65535/scene.headroom)
    const radius=width*.8+.69
    const row=x=>h*((i+.5)/12+.018*Math.sin((x/w*3+i)*Math.PI+index)+.03*(x/w-.5))
    const points=Array.from({length:96},(_,n)=>{
      const x=w*(.05+.9*n/95)
      return [x/w,(row(x)+.46*Math.sin(2*Math.PI*n/13))/h]
    })
    heals.push({...patchPins(points,w,h,radius),radius:1000*radius/Math.min(w,h),enabled:true,
      mode:'auto',feather:22,wireDetail:true,opacity:100,match:85})
    for(let x=Math.ceil(.05*w);x<.95*w;x++) {
      const y=row(x+.5),norm=Math.hypot(1,row(x+1)-row(x))
      for(let v=Math.floor(y-5);v<=Math.ceil(y+5);v++) {
        if(v<4 || v>=h-4)continue
        const weight=Math.min(1,.5+width/2-Math.abs(v+.5-y)/norm)
        if(weight<=0)continue
        const p=4*(v*w+x),alpha=weight*opacity
        for(let j=0;j<3;j++)data[p+j]=Math.round((1-alpha)*data[p+j]+alpha*rgb[j])
        const pixel=4*((h-1-v)*w+x)
        if(weight>.5 && error(clean,pixel-12*w,clean,pixel+12*w)>35)cores.push({pixel,opacity,bright})
      }
    }
  }
  if(ctx)ctx.putImageData(frame,0,0)
  renderer.setSource(source)
  const marked=draw([]),local=draw(heals)
  for(const mark of heals)mark.wireSignal=wireSignal(mark,source)
  const current=draw(heals)
  for(const {pixel,opacity,bright} of cores) {
    const key=opacity+(bright?' light':' dark')
    const row=totals[key]??={count:0,before:0,local:0,current:0}
    row.count++
    row.before+=error(marked,pixel,clean)
    row.local+=error(local,pixel,clean)
    row.current+=error(current,pixel,clean)
  }
}

export async function measureTransmission(renderer,display,file,index,totals) {
  const image=await createImageBitmap(file)
  const source=document.createElement('canvas')
  const scale=Math.min(1,980/Math.max(image.width,image.height)),portrait=index%2
  const w=source.width=Math.round((portrait?image.height:image.width)*scale)
  const h=source.height=Math.round((portrait?image.width:image.height)*scale)
  const ctx=source.getContext('2d',{willReadFrequently:true})
  if(portrait) {
    ctx.translate(w,0)
    ctx.rotate(Math.PI*.5)
    ctx.drawImage(image,0,0,h,w)
  } else ctx.drawImage(image,0,0,w,h)
  image.close()
  measure(renderer,display,source,index,totals)
}

// Copy one crop at a time. Inject the mark after demosaicing in linear
// sensor space, then compare the three developed images on screen.
export async function rawTransmission(renderer,display,image,log) {
  const {naturalWidth:w,naturalHeight:h,scene}=image
  const width=800,height=640,raw16=new Uint16Array(width*height*4)
  const totals={}
  let index=0
  for(let y=0;y+height<=h;y+=height) {
    for(let x=0;x+width<=w;x+=width) {
      for(let j=0;j<height;j++) {
        const start=4*(x+(y+j)*w)
        raw16.set(image.raw16.subarray(start,start+4*width),j*4*width)
      }
      measure(renderer,display,{width,height,scene,raw16},index++,totals)
    }
    await new Promise(requestAnimationFrame)
  }
  log(index+' RAW crops. Edge error, marked / local / measured.')
  for(const key of Object.keys(totals).sort()) {
    const {count,before,local,current}=totals[key]
    log(key+' ('+count+') '+[before,local,current].map(v=>(v/count).toFixed(2)).join(' / '))
  }
  return totals
}

export async function checkTransmission(renderer,display,check) {
  const totals={}
  for(const [index,name] of [1,4,5,7].entries()) {
    const file=await fetch('../assets/photos/'+name+'.jpg').then(r=>r.blob())
    await measureTransmission(renderer,display,file,index,totals)
  }
  for(const opacity of opacities) {
    const a=totals[opacity+' dark'],b=totals[opacity+' light']
    const local=(a.local+b.local)/(a.count+b.count)
    const current=(a.current+b.current)/(a.count+b.count)
    check('Edges under '+Math.round(opacity*100)+'% opacity wires, '+local.toFixed(2)+' → '+current.toFixed(2),
      a.count+b.count>100 && current<=(opacity===.1?local*.8:local+.3))
  }
}
