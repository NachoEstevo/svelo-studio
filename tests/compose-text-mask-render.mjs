import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+(process.env.PORT||4173)+'/'

async function exercise(){
  const {createLayer}=await import('/lib/compose/document.js')
  const {createCompositor}=await import('/render/compose/index.js')
  const {exportPsd}=await import('/render/compose/psd.js')
  const {exportDeep,deepLimit}=await import('/render/compose/deep.js')
  const {decodePng16}=await import('/lib/png-input.js')
  const sheet=(width,height)=>Object.assign(document.createElement('canvas'),{width,height})
  const png=c=>new Promise(resolve=>c.toBlob(resolve))
  let checks=0
  function check(name,ok){
    if(!ok)throw Error(name)
    checks++
  }
  const width=512,height=448
  const brush=sheet(320,176),ink=brush.getContext('2d')
  ink.fillRect(0,0,160,176)
  const mask=await png(brush)
  const sources=new Map([[mask,await createImageBitmap(mask)]])
  const style={strokeWidth:6,strokeColor:'#00ff00',strokeOpacity:1,shadowOpacity:1,
    shadowX:0,shadowY:160,shadowColor:'#0000ff',shadowBlur:3}
  const type=opts=>createLayer('text',{
    text:'HH',tracking:30,inkBounds:true,font:'Arial',size:116,weight:800,x:256,y:128,
    color:'#ff0000',style,mask,...opts
  })
  const doc=(...layers)=>({width,height,activeId:layers.at(-1).id,layers})
  const canvas=sheet(width,height),renderer=createCompositor(canvas)
  function draw(scene,api=renderer,target=canvas,w=scene.width,h=scene.height){
    api.draw(scene,sources,{width:w,height:h})
    return target.getContext('2d').getImageData(0,0,w,h).data
  }
  function stats(pixels,w=width){
    let left=0,right=0,bottom=0,top=0,peak=0,stroke=0,shadow=0,wide=0,soft=0
    for(let i=0;i<pixels.length;i+=4){
      const alpha=pixels[i+3]
      if(!alpha)continue
      peak=Math.max(peak,alpha)
      if(alpha>8&&alpha<246)soft++
      if(alpha<16)continue
      if((i/4)%w<w/2)left++
      else right++
      if(i<pixels.length/2)top++
      else bottom++
      if(pixels[i+1]>240&&pixels[i+2]<16)stroke++
      if(pixels[i+2]>240&&pixels[i]<16)shadow++
      if(pixels[i]>248&&pixels[i+1]>30&&pixels[i+1]<46)wide++
    }
    return {left,right,bottom,top,peak,stroke,shadow,wide,soft}
  }
  const label=type(),scene=doc(label)
  const erased=stats(draw(scene))
  check('Right letter, its outline and shadow disappear',erased.left>3000&&!erased.right)
  check('The surviving outline and offset shadow remain',erased.stroke>200&&erased.shadow>700&&erased.bottom>700)
  const resized=stats(draw(doc(type({text:'HHHH',size:148}))))
  check('Edited text reflows under normalized mask',resized.left>erased.left&&!resized.right)
  const turned=stats(draw(doc(type({rotation:90,flipX:true,scale:1.4,y:224,style:null}))))
  check('Mask rotates, flips and scales with type',turned.bottom>1000&&!turned.top)

  // A mutable brush mask must never participate in the static backdrop.
  const marker=createLayer('fill',{width:1,height:1,opacity:0.01})
  sources.set(brush,brush)
  const live=doc({...label,mask:brush},marker)
  const before=stats(draw(live))
  ink.clearRect(0,0,320,176)
  const clear=stats(draw(live))
  check('Live brush erases without changing source identity',before.left>3000&&!clear.left&&!clear.right)
  ink.fillStyle='#ffffff80'
  ink.fillRect(0,0,320,176)
  const partial=stats(draw(live))
  check('Half-coverage brush affects overlapping outline and fill once',Math.abs(partial.peak-128)<=1)
  ink.clearRect(0,0,320,176)
  const fade=ink.createLinearGradient(0,0,320,0)
  fade.addColorStop(0,'white')
  fade.addColorStop(1,'transparent')
  ink.fillStyle=fade
  ink.fillRect(0,0,320,176)
  for(const k of [.5,1,2]){
    const soft=stats(draw(live,renderer,canvas,width*k,height*k),width*k)
    check('Soft mask at scale '+k,soft.left>100&&soft.right>100&&soft.soft>k*k*4000)
  }
  ink.fillStyle='white'
  ink.fillRect(0,0,320,176)
  for(const props of [{},{rotation:15,scale:1.3},{text:'WILD',size:95,tracking:0,blur:3},{text:'HI',style:null}]){
    const ref=draw(doc(type({...props,mask:null})))
    const masked=draw(doc({...type(props),mask:brush}))
    check('Opaque mask keeps antialiasing '+JSON.stringify(props),
      ref.every((v,i)=>i%4!==3||Math.abs(v-masked[i])<=2))
  }
  const cached=doc(label,marker)
  draw(cached)
  check('Static backdrop retains erased type',!stats(draw(cached)).right)
  const replacement=await createImageBitmap(brush)
  const original=sources.get(mask)
  sources.set(mask,replacement)
  check('Replacing a decoded mask refreshes the cached text',stats(draw(cached)).right>100)
  sources.set(mask,original)
  replacement.close()

  const wide=sheet(width,height)
  const colorSpace='display-p3',api=createCompositor(wide,{colorSpace})
  check('P3 preview verified',api.colorSpace===colorSpace)
  const paint=sheet(width,height).getContext('2d',{colorSpace})
  paint.fillStyle='color(display-p3 1 .15 .2)'
  paint.fillRect(0,0,width,height)
  const asset=await png(paint.canvas)
  sources.set(asset,await createImageBitmap(asset))
  const paper=type({color:'#ffffff',style:null})
  for(const blend of ['source-over','multiply']){
    const photo=createLayer('image',{asset,width,height,clipTo:paper.id,blend})
    const clipped=stats(draw(doc(paper,photo),api,wide))
    check('Wide photo clipped to surviving type, '+blend,clipped.wide>750&&!clipped.right)
  }
  const base=createLayer('fill',{width,height,color:'#000000'})
  const clip=draw(doc(base,type({clipTo:base.id})))
  check('Masked text as clipping child',stats(clip).stroke>200&&!clip.some((v,i)=>i%4!==3&&i/4%width>=256&&v))
  api.dispose()

  function compare(name,actual,expected){
    let delta=0,peak=0
    check(name+' dimensions',actual.length===expected.length)
    for(let i=0;i<actual.length;i++){
      const d=Math.abs(actual[i]-expected[i])
      delta+=d
      peak=Math.max(peak,d)
    }
    const mean=delta/actual.length
    check(name+' mean '+mean+' peak '+peak,mean<.16&&peak<=12)
  }
  const alpha=rgba=>rgba.filter((_,i)=>i%4===3)
  const poster=type({x:1152,y:240,size:180,tracking:0,text:'HHHHHHHHHHHHHHHHHH',blur:3,
    rotation:-4,flipX:true,style:{...style,shadowBlur:8,shadowY:220}})
  const photo=createLayer('image',{asset,width:2304,height:768,clipTo:poster.id})
  const design={width:2304,height:768,activeId:poster.id,layers:[poster,photo]}
  check('Text blur supported in 16-bit PNG',deepLimit(design)==='')
  check('Photo blur limit unchanged',/blur/.test(deepLimit({...design,layers:[poster,{...photo,blur:2}]})))
  for(const edge of [2304,1152]){
    const h=edge/3
    const preview=draw(design,renderer,canvas,edge,h)
    const expected=alpha(preview)
    check('Masked photo type retains the shadow after blur',stats(preview,edge).bottom>200)
    if(edge===2304)check('Surviving letters span tile boundaries',
      expected.some((v,i)=>v>64&&i%edge>=2048)&&expected.some((v,i)=>v>64&&i%edge<1536))
    const flat=await renderer.exportImage(design,sources,{maxEdge:edge})
    const bitmap=await createImageBitmap(flat),ctx=sheet(edge,h).getContext('2d')
    ctx.drawImage(bitmap,0,0)
    bitmap.close()
    compare('PNG '+edge,alpha(ctx.getImageData(0,0,edge,h).data),expected)
    const deep=await exportDeep(design,{colorSpace,maxEdge:edge})
    const out=await decodePng16(new Uint8Array(await deep.arrayBuffer()))
    compare('Deep clipped P3 '+edge,alpha(out.raw16).map(n=>Math.round(n/257)),expected)
    check('P3 photo inside 16-bit type '+edge,out.raw16.some((n,i)=>!(i%4)&&n>64000&&out.raw16[i+3]>65000))
    if(edge!==2304)continue
    const psd=await exportPsd(design,sources)
    const bytes=new Uint8Array(await psd.arrayBuffer()),data=new DataView(bytes.buffer)
    const u32=i=>data.getUint32(i)
    // One clipping pair produces one cropped raster layer and the full composite.
    const info=34+u32(30),record=info+10
    check('PSD contains the isolated clipping pair',data.getInt16(record-2)===-1)
    const y=u32(record),x=u32(record+4),w=u32(record+12)-x,rows=u32(record+8)-y
    const offset=record+58+u32(record+54)+3*u32(record+20)+2
    const layer=new Uint8Array(expected.length)
    for(let j=0;j<rows;j++)layer.set(bytes.subarray(offset+j*w,offset+(j+1)*w),(y+j)*edge+x)
    compare('PSD layer',layer,expected)
    compare('PSD merged',bytes.slice(-expected.length),expected)
  }
  check('Original layer is still editable text',label.type==='text'&&label.text==='HH'&&label.mask===mask&&!label.asset)
  renderer.dispose()
  for(const src of sources.values())src.close?.()
  return checks
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin+'render/compose/index.js')
    const checks=await page.evaluate(exercise)
    assert.deepEqual(errors,[])
    console.log('PASS',engine,browser.version(),checks,'editable type mask checks')
  }finally{await browser.close()}
}
