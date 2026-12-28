import {createCompositor,layerBounds} from '../render/compose/index.js'
import {createLayer} from '../lib/compose/document-layer.js'

function sample(rgba,width,filter){
  let count=0,x=0,y=0,peak=0
  for(let i=0;i<rgba.length;i+=4){
    const alpha=rgba[i+3]
    if(!alpha||!filter(rgba[i],rgba[i+1],rgba[i+2],alpha))continue
    x+=i/4%width
    y+=Math.floor(i/4/width)
    count++
    peak=Math.max(peak,alpha)
  }
  return {x:x/count,y:y/count,count,peak}
}

function inkBox(rgba,width,from,to){
  let left=width,right=0,top=to,bottom=0
  for(let y=from;y<to;y++)for(let x=0;x<width;x++){
    if(rgba[4*(y*width+x)+3]<16)continue
    left=Math.min(left,x)
    top=Math.min(top,y)
    right=Math.max(right,x+1)
    bottom=Math.max(bottom,y+1)
  }
  return {left,right,top,bottom}
}

export async function styles(check){
  const width=512,height=448
  const canvas=document.createElement('canvas')
  const api=createCompositor(canvas),sources=new Map()
  const text=(style,changes)=>createLayer('text',{
    text:'H',x:210,y:180,size:88,color:'#ff0000',weight:850,style,...changes
  })
  function frame(layer){return {width,height,layers:[layer],activeId:layer.id}}
  function draw(layer,scale=1){
    api.draw(frame(layer),sources,{width:width*scale,height:height*scale})
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
  }
  const body=(r,g,b,a)=>r>250&&g<3&&b<3&&a>=120
  const stroke=(r,g,b,a)=>g>250&&a>55
  const shadow=(r,g,b,a)=>b>240&&a>=4
  const near=(actual,expected)=>Math.abs(actual-expected)<1.5
  const outline={strokeWidth:6,strokeOpacity:.5,strokeColor:'#00ff00'}
  const shade={shadowX:120,shadowY:0,shadowColor:'#0000ff',shadowBlur:0,shadowOpacity:.5}
  try{
    const caps=text(null,{text:'WILD',x:256,y:224,tracking:-3,inkBounds:true})
    const box=inkBox(draw(caps),width,0,height)
    const legacy=layerBounds({...caps,inkBounds:false})
    const tight=layerBounds(caps)
    check('Capitals center on actual ink',near((box.left+box.right)/2,caps.x)&&near((box.top+box.bottom)/2,caps.y))
    check('Ink box fits letters without reserving descenders',near(tight.height,box.bottom-box.top)&&tight.height<legacy.height*.95)
    const old=draw({...caps,inkBounds:undefined})
    check('Absent placement flag keeps the previous layout',near(legacy.height,layerBounds({...caps,inkBounds:undefined}).height)&&
      inkBox(old,width,0,height).bottom<box.bottom-3)
    for(const align of ['left','center','right']){
      const rgba=draw({...caps,text:'WIDE\nI',align,lineHeight:1.3})
      const a=inkBox(rgba,width,0,height/2),b=inkBox(rgba,width,height/2,height)
      const anchor=box=>align==='center'?(box.left+box.right)/2:box[align]
      check('Ink alignment · '+align,near(anchor(a),anchor(b)))
    }
    check('Empty line keeps its leading',layerBounds({...caps,text:'A\n\nA'}).height>layerBounds({...caps,text:'A\nA'}).height+caps.size)
    check('Blank text can still be selected',layerBounds({...caps,text:''}).height>0)
    const before=layerBounds(text()),after=layerBounds(text(outline))
    check('Stroke increases bounds on all sides',after.width-before.width===12&&after.height-before.height===12)
    const plain=sample(draw(text()),width,body)
    const outlined=draw(text(outline))
    const face=sample(outlined,width,body)
    const edge=sample(outlined,width,stroke)
    check('Outline keeps text anchored',near(face.x,plain.x)&&near(face.y,plain.y))
    check('Stroke color and alpha',edge.count>300&&Math.abs(edge.peak-128)<=2)
    const combined=draw(text({...outline,...shade},{opacity:.5}))
    check('Body opacity applied once',Math.abs(sample(combined,width,body).peak-128)<=1)
    check('Stroke opacity multiplied by layer opacity',Math.abs(sample(combined,width,stroke).peak-64)<=2)
    check('Shadow opacity multiplied by layer opacity',Math.abs(sample(combined,width,shadow).peak-64)<=2)
    for(const [options,dx,dy] of [
      [{},120,0],[{flipX:true},-120,0],[{rotation:90},0,120],[{scale:1.4},168,0]
    ]){
      const rgba=draw(text(shade,options))
      const ink=sample(rgba,width,body)
      const cast=sample(rgba,width,shadow)
      check('Shadow follows '+JSON.stringify(options),near(cast.x-ink.x,dx)&&near(cast.y-ink.y,dy))
    }
    const hard=sample(draw(text(shade)),width,shadow)
    const soft=sample(draw(text({...shade,shadowBlur:12})),width,shadow)
    check('Blur spreads shadow and reduces peak alpha',soft.count>hard.count*1.3&&soft.peak<hard.peak&&soft.peak>15)
    const small=sample(draw(text({...shade,shadowBlur:12}),.5),width/2,shadow)
    check('Shadow scales with preview',Math.abs(small.peak-soft.peak)<10&&near(small.x*2,soft.x))
    const outside=draw(text({...shade,shadowX:300,shadowBlur:18},{x:-150}))
    check('Shadow from outside canvas',sample(outside,width,body).count===0&&sample(outside,width,shadow).count>300)
    const label=text({...outline,...shade,shadowBlur:14},{rotation:-18,contrast:12,blur:1})
    const reference=draw(label)
    const png=await api.exportImage(frame(label),sources)
    const image=await createImageBitmap(png)
    const ctx=canvas.getContext('2d')
    ctx.clearRect(0,0,width,height)
    ctx.drawImage(image,0,0)
    image.close()
    const actual=ctx.getImageData(0,0,width,height).data
    let error=0
    for(let i=3;i<actual.length;i+=4)error=Math.max(error,Math.abs(actual[i]-reference[i]))
    check('Styled text export retains alpha including shadow and layer blur',error<=3)
  }finally{
    api.dispose()
    canvas.width=0
  }
}
