import {createCompositor} from '../render/compose/index.js'
import {createLayer} from '../lib/compose/document-layer.js'

const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
function percentile(samples,p){
  return samples.slice().sort((a,b)=>a-b)[Math.min(samples.length-1,Math.floor(samples.length*p))].toFixed(2)
}
function sheet(w,h){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas.getContext('2d',{willReadFrequently:true})
}
async function photos(sources){
  const layers=[]
  for(const index of [1,4,6]){
    const asset=await (await fetch('../assets/photos/'+index+'.jpg')).blob()
    const source=await createImageBitmap(asset)
    sources.set(asset,source)
    const {width,height}=source
    layers.push(createLayer('image',{asset,width,height,scale:Math.max(2560/width,1707/height),x:1280,y:854}))
  }
  return layers
}
async function timings(check,log){
  const canvas=document.createElement('canvas'),api=createCompositor(canvas)
  const sources=new Map(),[mountain,forest,lake]=await photos(sources)
  const view={width:1536,height:1024}
  const matte=sheet(640,427)
  const gradient=matte.createLinearGradient(0,100,0,370)
  gradient.addColorStop(0,'#fff')
  gradient.addColorStop(1,'#fff0')
  matte.fillStyle=gradient
  matte.fillRect(0,0,640,427)
  const mask=await new Promise(resolve=>matte.canvas.toBlob(resolve))
  sources.set(mask,await createImageBitmap(mask))
  const type=createLayer('text',{text:'Patagonia',font:'DM Sans',weight:690,size:160,x:1280,y:1200,inkBounds:true})
  const background=[mountain,
    createLayer('image',{...forest,blend:'soft-light',opacity:.4,brightness:-12}),
    createLayer('fill',{width:2560,height:1707,opacity:.2,color:'#4499bb',blend:'overlay'}),
    createLayer('image',{...lake,mask,opacity:.72,blur:3})]
  const selected=background.pop()
  const doc={width:2560,height:1707}
  const detail=createLayer('image',{...selected,scale:.24,blur:15,brightness:10})
  const adjustment=createLayer('adjustment',{saturation:-60})
  const styled=createLayer('text',{...type,style:{strokeWidth:5,shadowOpacity:.75,shadowBlur:11}})
  const clipped=createLayer('image',{...forest,id:'photo-title',clipTo:type.id})
  for(const active of [type,selected,detail,adjustment,styled,clipped]){
    const below=active===clipped?[...background,type]:
      active===type||active===adjustment||active===styled?[...background,selected]:background
    const draw=[],read=[],period=[]
    let last
    for(let n=0;n<25;n++){
      await frame()
      const moving=active.type==='adjustment'?createLayer(active.type,{...active,brightness:n}):
        createLayer(active.type,{...active,x:active.x+n*3,rotation:n*.25})
      const start=performance.now()
      api.draw({...doc,layers:[...below,moving],activeId:moving.id},sources,view)
      const elapsed=performance.now()-start
      const pixel=canvas.getContext('2d').getImageData(680,410,1,1).data
      if(n===0)check('Benchmark opaque sample',pixel[3]===255)
      if(n>=5){
        draw.push(elapsed)
        read.push(performance.now()-start)
        period.push(start-last)
      }
      last=start
    }
    const label=active===adjustment?'Adjust brightness':active===detail?'Move detail':
      active===styled?'Move styled text':active===clipped?'Move photo inside type':'Move '+active.type
    log(label+' · 1536×1024 · JS median '+percentile(draw,.5)+' ms · incl. readback median '+
      percentile(read,.5)+' ms p95 '+percentile(read,.95)+' ms · frame interval median '+percentile(period,.5)+' ms')
  }
  const start=performance.now(),layers=[...background,selected,type]
  const jpeg=await api.exportImage({...doc,layers},sources,{type:'image/jpeg'})
  log('2560×1707 real JPEG · '+Math.round(performance.now()-start)+' ms · '+jpeg.size+' bytes')
  check('Photographic JPEG',jpeg.size>100000)
  const grades=Array.from({length:24},(_,i)=>createLayer('adjustment',{saturation:i%2?4:-4,opacity:.7}))
  const stop=new AbortController()
  const pending=performance.now()
  let aborted=false
  setTimeout(()=>stop.abort(),0)
  try{
    await api.exportImage({...doc,layers:[mountain,...grades]},sources,{type:'image/jpeg',signal:stop.signal})
  }catch(e){aborted=e.name==='AbortError'}
  log('Queued cancellation during a 25-layer export · '+Math.round(performance.now()-pending)+' ms')
  check('Cancel before encoding a deep stack',aborted)
  api.dispose()
  canvas.width=0
  for(const value of sources.values())value.close()
}

async function largePng(api,check,log){
  const w=6000,h=4000
  const doc={width:w,height:h,layers:[
    createLayer('fill',{width:w,height:h,color:'#326486',brightness:-50}),
    createLayer('fill',{width:3000,height:h,x:4500,y:2000,color:'#223344',blur:14}),
    createLayer('fill',{width:180,height:180,x:2048,y:640,color:'#ffffff',rotation:45}),
    createLayer('text',{text:'Svelo',x:4096,y:1152,size:300,rotation:-17,color:'#ffc499'})
  ]}
  const sources=new Map()
  const abort=new AbortController()
  let stopped=false
  try{
    await api.exportImage(doc,sources,{type:'image/png',signal:abort.signal,onProgress:()=>abort.abort()})
  }catch(error){stopped=error.name==='AbortError'}
  check('A canceled strip export can be restarted',stopped)
  const start=performance.now(),steps=[]
  const blob=await api.exportImage(doc,sources,{type:'image/png',onProgress:p=>steps.push(p)})
  log('6000×4000 synthetic PNG · '+Math.round(performance.now()-start)+' ms · '+steps.length+' strips · '+blob.size+' bytes')
  check('Ordered progress',steps.length>4&&steps.at(-1)===1&&steps.every((p,i)=>p>(steps[i-1]||0)))
  const decoded=await createImageBitmap(blob)
  check('24 MP streamed PNG dimensions',decoded.width===w&&decoded.height===h)
  const section=sheet(w,1)
  for(const y of [0,320,3600,h-1]){
    section.drawImage(decoded,0,-y)
    const row=section.getImageData(0,0,w,1).data
    const left=[25,50,67],right=[34,51,68]
    let seams=0
    for(let x=0;x<w;x++){
      const expected=x<3000?left:right
      if(Math.abs(x-3000)>60&&expected.some((c,i)=>Math.abs(c-row[4*x+i])>1)||row[4*x+3]!==255)seams++
    }
    check('Opaque fill and tile boundaries at y='+y,seams===0)
  }
  section.drawImage(decoded,0,-640)
  const middle=section.getImageData(2047,0,3,1).data
  check('Rotated shape spans vertical tile seam',middle.every(v=>v===255))
  decoded.close()
  try{
    await api.exportImage({...doc,width:9000,height:8000},sources,{type:'image/jpeg'})
    throw Error('Oversized JPEG accepted')
  }catch(e){check('Large JPEG safety limit',/64 megapixels/.test(e.message))}
}

async function largePhoto(api,check,log){
  const width=4608,height=3072
  const sources=new Map(),[mountain,forest,lake]=await photos(sources)
  const image=(layer,props)=>createLayer('image',{...layer,x:width/2,y:height/2,scale:width/layer.width,...props})
  const matte=sheet(512,340)
  const gradient=matte.createLinearGradient(0,25,450,295)
  gradient.addColorStop(0,'#fff')
  gradient.addColorStop(1,'#fff0')
  matte.fillStyle=gradient
  matte.fillRect(0,0,512,340)
  const mask=await new Promise(resolve=>matte.canvas.toBlob(resolve))
  sources.set(mask,await createImageBitmap(mask))
  const title=createLayer('text',{
    text:'Patagonia',size:330,x:2304,y:1792,rotation:-5,inkBounds:true,
    style:{shadowOpacity:.72,shadowBlur:31,shadowX:13,shadowY:33,strokeWidth:7}
  })
  const doc={width,height,activeId:mountain.id,layers:[
    image(mountain,{scale:1.82}),
    image(forest,{opacity:.35,blend:'overlay',contrast:18}),
    image(lake,{opacity:.73,mask,blur:12,rotation:9}),
    createLayer('adjustment',{brightness:-5,saturation:25,opacity:.8}),title,
    image(mountain,{id:'photo-title',clipTo:title.id,blend:'multiply',brightness:8,rotation:-7})
  ]}
  const preview=sheet(width,height),reference=createCompositor(preview.canvas)
  try{
    const probes=[]
    function sample(x,y,w,h){probes.push({x,y,w,h,rgba:preview.getImageData(x,y,w,h).data})}
    reference.draw(doc,sources)
    for(let y=448;y<height;y+=448)sample(0,y-2,width,4)
    for(let x=2048;x<width;x+=2048)sample(x-2,0,4,height)
    reference.dispose()
    preview.canvas.width=0
    const strips=[]
    const start=performance.now()
    const blob=await api.exportImage(doc,sources,{onProgress:p=>strips.push(p)})
    log('4608×3072 photographic PNG · '+Math.round(performance.now()-start)+' ms · '+strips.length+' strips · '+blob.size+' bytes')
    const decoded=await createImageBitmap(blob)
    check('Photographic strip export dimensions',decoded.width===width&&decoded.height===height&&strips.length===7)
    const reader=sheet(width,4)
    let error=0,count=0,peak=0,transparent=0
    for(const {x,y,w,h,rgba} of probes){
      reader.canvas.width=w
      reader.canvas.height=h
      reader.drawImage(decoded,-x,-y)
      const result=reader.getImageData(0,0,w,h).data
      for(let i=0;i<result.length;i++){
        if(i%4===3){
          if(result[i]!==255)transparent++
          continue
        }
        const delta=Math.abs(result[i]-rgba[i])
        peak=Math.max(peak,delta)
        error+=delta
        count++
      }
    }
    decoded.close()
    log('Cross-boundary RGB deviation · mean '+(error/count).toFixed(3)+' · peak '+peak+' · '+count/3+' pixels')
    check('Opaque photo through adjustments at every strip and tile boundary',transparent===0)
    check('Photo preview matches streamed export across seams',error/count<1.5&&peak<=25)
  }finally{
    reference.dispose()
    preview.canvas.width=0
    for(const item of sources.values())item.close()
  }
}

export async function benchmark(api,canvas,check,log){
  await timings(check,log)
  await largePng(api,check,log)
  await largePhoto(api,check,log)
}
