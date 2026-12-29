import {createCompositor,layerBounds,blendModes} from '../render/compose/index.js'
import {createLayer} from '../lib/compose/document-layer.js'
import {styles} from './compose-render-styles.js'
import {clipping} from './compose-render-clip.js'
import {repeatability} from './compose-render-repeat.js'

const canvas=document.querySelector('canvas'),out=document.querySelector('pre')
const compositor=createCompositor(canvas)
const log=line=>out.textContent+=line+'\n'
function check(name,ok){
  if(!ok)throw Error(name)
  log('PASS '+name)
}
const sources=new Map()
const full={width:160,height:120}
const layer=(type,options)=>createLayer(type,{...full,...options})
const fill=(color,options)=>layer('fill',{color,...options})
const draw=(layers,view=full,doc=full)=>compositor.draw({...doc,layers,activeId:layers.at(-1)?.id},sources,view)
function sheet(w,h){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas.getContext('2d')
}
const read=(x,y,w=1,h=1)=>canvas.getContext('2d').getImageData(x,y,w,h).data
const near=(a,b,d=1)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=d)
function pixel(name,x,y,rgba,d=1){
  const got=read(x,y)
  if(!near(got,rgba,d))throw Error(name+' expected '+rgba+' got '+got)
  log('PASS '+name)
}
const id=()=>new Blob(['fixture'],{type:'image/png'})
async function rasterTests(){
  const red=fill('#ff0000')
  const blue=fill('#0000ff',{opacity:.5})
  draw([red,blue])
  pixel('Opacity',80,60,[127,0,128,255])
  draw([red,fill('#0000ff',{visible:false})])
  pixel('Hidden layer',80,60,[255,0,0,255])
  draw([fill('#0000ff',{opacity:0})])
  pixel('Empty alpha',80,60,[0,0,0,0])
  draw([red,fill('#0000ff',{blend:'multiply'})])
  pixel('Multiply',80,60,[0,0,0,255])
  draw([red,fill('#0000ff',{blend:'screen'})])
  pixel('Screen',80,60,[255,0,255,255])
  const probe=sheet(1,1)
  for(const blend of blendModes){
    probe.globalCompositeOperation='source-over'
    probe.fillStyle='#7e7f9c';probe.fillRect(0,0,1,1)
    probe.globalCompositeOperation=blend
    probe.fillStyle='#04d3ae';probe.fillRect(0,0,1,1)
    draw([fill('#7e7f9c'),fill('#04d3ae',{blend})])
    check('Blend '+blend,probe.globalCompositeOperation===blend&&near(read(11,11),probe.getImageData(0,0,1,1).data,2))
  }
  const asset=id(),mask=id()
  const image=sheet(160,120)
  image.fillStyle='#f80';image.fillRect(0,0,80,120)
  image.fillStyle='#01f';image.fillRect(80,0,80,120)
  const bitmap=await createImageBitmap(image.canvas)
  sources.set(asset,bitmap)
  const frame=options=>layer('image',{asset,...options})
  draw([frame({rotation:90,scale:.5})])
  pixel('Rotated and scaled left',80,40,[255,136,0,255])
  pixel('Rotated and scaled right',80,80,[0,17,255,255])
  pixel('Outside transformed image',42,57,[0,0,0,0])
  draw([frame({flipX:true})])
  pixel('Horizontal reflection',30,60,[0,17,255,255])
  const matte=sheet(16,12)
  matte.fillStyle='rgba(0,0,0,.5)';matte.fillRect(0,0,8,12)
  sources.set(mask,matte.canvas)
  const cutout=frame({mask,flipX:true})
  const outline=fill('#ffffff',{opacity:.1,x:-150})
  draw([cutout,outline])
  pixel('Mask follows flip',30,30,[0,0,0,0])
  pixel('Reduced alpha mask',130,30,[255,136,0,128],2)
  matte.clearRect(0,0,16,12)
  draw([cutout,outline])
  pixel('Live canvas masks invalidate cache',130,30,[0,0,0,0])
  const below=frame()
  draw([below,outline])
  sources.set(asset,await createImageBitmap(probe.canvas))
  draw([below,outline])
  check('Reloading an immutable asset invalidates cache',near(read(20,20),probe.getImageData(0,0,1,1).data))
  sources.get(asset).close()
  sources.set(asset,bitmap)
  draw([frame({saturation:-100})])
  pixel('Saturation and transfer preserve luma',50,30,[151,151,151,255],2)
  draw([frame({brightness:-50})])
  pixel('Brightness',50,30,[128,68,0,255])
  draw([frame({contrast:-100,opacity:.5})])
  pixel('Contrast and opacity',50,30,[128,128,128,128],2)
  draw([frame({blur:6})])
  pixel('Uniform corner stays opaque',0,0,[255,136,0,255],2)
  check('Blur blends both sides of edge',read(81,60)[0]>50&&read(79,60)[0]<205)
  matte.fillStyle='#fff';matte.fillRect(0,0,8,12)
  draw([frame({mask,blur:18,brightness:-15})])
  pixel('Mask clips the blur after grading',100,40,[0,0,0,0])
  check('Mask keeps adjusted color',near(read(25,40),[217,116,0,255],4))
  draw([fill('#44cc88',{blur:6,width:80,x:80})])
  pixel('No dark blur fringe',40,60,[68,204,136,136],6)
  const text=layer('text',{text:'Abc\nAb',size:32,align:'left',color:'#ffffff'})
  const box=layerBounds(text)
  check('Multi-line metrics',box.width>40&&box.height>45)
  check('Tracking changes measured width',layerBounds({...text,tracking:4}).width>box.width)
  draw([text])
  const a=read(0,0,160,120)
  check('Text paints',a.some((v,i)=>i%4===3&&v>250))
  draw([layer('text',{...text,align:'right'})])
  check('Alignment changes the second line',!near(a,read(0,0,160,120)))
  return {cutout,asset}
}
function blurBoundaries(){
  for(const blur of [1,4,8,32,64]){
    const frame={width:2600,height:128}
    function ramp(x){
      const bar=fill('#ffffff',{x:x+900,y:64,width:1800,height:380,blur})
      draw([bar],frame,frame)
      return read(x-32,32,64)
    }
    check('Blur '+blur+' across tile and away from seam',near(ramp(2048),ramp(1792),2))
    const odd={width:2591,height:115}
    draw([fill('#ffffff',{...odd,blur})],odd,odd)
    pixel('Opaque fractional edge after blur '+blur,2590,114,[255,255,255,255])
  }
}

async function adjustments(){
  const grade=options=>createLayer('adjustment',options)
  const gray=grade({saturation:-100})
  const red=fill('#ff0000')
  const green=fill('#00ff00',{width:60,x:32})
  const blue=fill('#0000ff',{width:40,x:140})
  draw([red,green,gray,blue])
  pixel('Adjustment covers first layer',80,50,[54,54,54,255],2)
  pixel('Adjustment covers second layer',30,50,[182,182,182,255],2)
  pixel('Adjustment leaves upper layers intact',150,50,[0,0,255,255])
  draw([red,grade({brightness:-100,opacity:.5})])
  pixel('Adjustment opacity',80,50,[127,0,0,255],2)
  draw([red,grade({brightness:-100,visible:false}),grade({})])
  pixel('Hidden and neutral adjustments',80,50,[255,0,0,255])
  draw([red,grade({contrast:-100}),grade({brightness:100})])
  pixel('Adjustment layer order',80,50,[255,255,255,255],2)
  const cutout=fill('#ff0000',{x:40,width:80,opacity:.5})
  draw([cutout,gray])
  pixel('Adjustment retains partial alpha',30,50,[54,54,54,128],2)
  pixel('Adjustment leaves clear pixels alone',130,50,[0,0,0,0])
  draw([cutout,grade({saturation:-100,opacity:.5})])
  pixel('Partial adjustment over partial alpha',30,50,[155,27,27,128],3)
  const matte=sheet(160,120),mask=id()
  matte.fillRect(0,0,80,120)
  sources.set(mask,matte.canvas)
  const folder={id:'outer',name:'Scene',opacity:.5,visible:true,blend:'source-over'}
  const inner={...folder,id:'inner',opacity:1}
  const folders=[folder,inner]
  const fg=fill('#0000ff',{folders})
  const mono=grade({...full,folders,mask,saturation:-100})
  draw([red,fill('#00ff00',{folders}),fg,mono])
  pixel('Nested masked adjustment fades with group once',30,50,[136,9,9,255],2)
  pixel('Group opacity on overlapping layers',130,50,[127,0,128,255],2)
  draw([red,grade({...full,folders,mask,saturation:-100})])
  pixel('Group adjustment cannot affect parent',30,50,[255,0,0,255])
  draw([cutout,grade({...full,mask})])
  pixel('Neutral adjustment with mask preserves alpha',30,50,[255,0,0,128],2)
  draw([cutout,grade({...full,mask,saturation:-100})])
  pixel('Masked adjustment preserves alpha',30,50,[54,54,54,128],2)
  draw([red,layer('image',{asset:id(),folders:[{...folder,visible:false}]})])
  pixel('Hidden group skips unresolved assets',30,50,[255,0,0,255])
  sources.delete(mask)
  const doc={...full,layers:[cutout,gray]}
  const out=await compositor.exportImage(doc,sources)
  const decoded=await createImageBitmap(out)
  const ctx=sheet(160,120)
  ctx.drawImage(decoded,0,0)
  decoded.close()
  check('Adjusted PNG retains partial alpha',near(ctx.getImageData(30,50,1,1).data,[54,54,54,128],2))
}

async function outputs(cutout){
  for(const type of ['image/png','image/jpeg']){
    const blob=await compositor.exportImage({...full,layers:[cutout]},sources,{type,maxEdge:80})
    const image=await createImageBitmap(blob)
    check('File and long edge '+type,blob.type===type&&image.width===80&&image.height===60)
    const head=String.fromCharCode(...new Uint8Array(await blob.slice(0,2048).arrayBuffer()))
    check('Color profile '+type,type.endsWith('png')?/sRGB|iCCP/.test(head):head.includes('ICC_PROFILE'))
    const brush=sheet(80,60)
    brush.drawImage(image,0,0);image.close()
    const background=type.endsWith('png')?[0,0,0,0]:[255,255,255,255]
    check('Export background '+type,near(brush.getImageData(8,15,1,1).data,background,2))
    check('Export subject '+type,near(brush.getImageData(65,15,1,1).data,[255,136,0,255],4))
  }
}
try{
  await document.fonts.load('700 32px "DM Sans"')
  const {cutout,asset}=await rasterTests()
  blurBoundaries()
  await adjustments()
  await styles(check)
  await clipping(check)
  await repeatability(check,log)
  await outputs(cutout)
  if(location.search.includes('stress')){
    const {benchmark}=await import('./compose-render-bench.js')
    await benchmark(compositor,canvas,check,log)
  }
  if(location.search.includes('limits')){
    const {limits}=await import('./compose-render-limits.js')
    await limits(compositor,check,log)
  }
  sources.get(asset).close()
  document.body.dataset.result='pass'
}catch(error){
  log(error.stack||error.message)
  document.body.dataset.result='fail'
  console.error(error)
}finally{
  compositor.dispose()
}
