import {createLayer,blendModes} from '../lib/compose/document-layer.js'
import {createCompositor} from '../render/compose/index.js'

function sheet(width,height){
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas.getContext('2d')
}
const png=canvas=>new Promise(resolve=>canvas.toBlob(resolve))
const near=(a,b,tolerance)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance)

export async function clipping(check){
  const width=160,height=120,frame={width,height}
  const target=sheet(width,height),api=createCompositor(target.canvas)
  const patch=sheet(width,height),matte=sheet(16,12)
  patch.fillStyle='#00ff00'
  patch.fillRect(0,0,width,height)
  const asset=await png(patch.canvas)
  matte.fillStyle='rgba(255,255,255,.5)'
  matte.fillRect(0,0,16,12)
  const mask=await png(matte.canvas)
  const sources=new Map([[asset,await createImageBitmap(asset)],[mask,await createImageBitmap(mask)]])
  const fill=(color,opts={})=>createLayer('fill',{...frame,color,...opts})
  const photo=(base,opts={})=>createLayer('image',{...frame,asset,clipTo:base.id,...opts})
  const draw=(layers,media=sources,activeId=layers.at(-1).id)=>api.draw({...frame,layers,activeId},media)
  const read=(x,y)=>target.getImageData(x,y,1,1).data
  const data=()=>target.getImageData(0,0,width,height).data
  function pixel(name,x,y,rgba,tolerance=2){
    const actual=read(x,y)
    if(!near(actual,rgba,tolerance))throw Error(name+' expected '+rgba+' got '+actual)
    check(name,true)
  }
  try{
    const base=fill('#ff0000',{width:80,height:80,x:80,y:60,opacity:.5})
    const child=photo(base)
    const back=fill('#0000ff')
    draw([base,child])
    pixel('Clipped photo keeps base opacity',80,60,[0,255,0,128])
    pixel('Clipping does not leak into transparent pixels',10,10,[0,0,0,0])
    draw([back,base,child])
    pixel('Base opacity applied once over lower layers',80,60,[0,128,127,255])
    pixel('Unrelated background excluded from silhouette',10,10,[0,0,255,255])
    draw([back,{...base,visible:false},child],new Map())
    pixel('Hidden base suppresses child without decoding it',80,60,[0,0,255,255])
    draw([back,{...base,opacity:0},child],new Map())
    pixel('Zero opacity base suppresses child',80,60,[0,0,255,255])
    draw([base,{...child,visible:false}],new Map())
    pixel('Hidden child leaves base intact',80,60,[255,0,0,128])
    draw([base,photo(base,{x:160,brightness:-50,mask})])
    pixel('Clipped photo moves independently',60,60,[255,0,0,128])
    pixel('Masked and graded child',100,60,[127,64,0,128],3)
    draw([back,{...base,blend:'multiply'},child])
    pixel('Base blend applies to the finished pair',80,60,[0,0,127,255])

    const faded=fill('#804020',{mask})
    const reference=sheet(1,1)
    for(const blend of blendModes){
      reference.globalAlpha=1
      reference.globalCompositeOperation='source-over'
      reference.fillStyle=faded.color
      reference.fillRect(0,0,1,1)
      reference.globalAlpha=.72
      reference.globalCompositeOperation=blend
      reference.fillStyle='#2080d0'
      reference.fillRect(0,0,1,1)
      const expected=reference.getImageData(0,0,1,1).data
      expected[3]=128
      const top=fill('#2080d0',{clipTo:faded.id,blend,opacity:.72})
      draw([faded,top])
      pixel('Clipped blend '+blend,80,60,expected,4)
    }

    const title=createLayer('text',{
      text:'S',size:84,x:80,y:60,weight:900,rotation:-11,inkBounds:true,
      style:{strokeWidth:3,shadowOpacity:.52,shadowX:9,shadowY:-3,shadowBlur:4}
    })
    draw([title])
    const letters=data()
    draw([title,photo(title)])
    const actual=data()
    let peak=0,painted=0,unexpected=0,soft=0
    for(let i=0;i<actual.length;i+=4){
      peak=Math.max(peak,Math.abs(actual[i+3]-letters[i+3]))
      if(actual[i+3]>10){
        painted++
        if(actual[i+3]<220)soft++
        if(actual[i+1]<248||actual[i]>7||actual[i+2]>7)unexpected++
      }
    }
    check('Editable type including stroke and soft shadow defines clip alpha',peak<=3&&painted>500&&soft>80)
    check('Photo fills styled glyphs',unexpected===0)
    const exported=await api.exportImage({...frame,layers:[title,photo(title)]},sources)
    const bitmap=await createImageBitmap(exported)
    target.clearRect(0,0,width,height)
    target.drawImage(bitmap,0,0)
    bitmap.close()
    const flattened=data()
    check('Clipped title survives PNG export',actual.every((v,i)=>i%4!==3||Math.abs(v-flattened[i])<=3))

    const front=fill('#777777',{x:-200})
    draw([base,child,front])
    pixel('Cached pair',80,60,[0,255,0,128])
    draw([base,photo(base,{x:200}),front])
    pixel('Moving a clipped photo invalidates backdrop cache',80,60,[255,0,0,128])
    draw([base,front])
    pixel('Removing clipped photo restores base from cache',80,60,[255,0,0,128])
    let rejected=false
    try{draw([back,child])}catch(error){rejected=/clipping mask/i.test(error.message)}
    check('Broken clip does not rebind to a different base',rejected)
  }finally{
    api.dispose()
    target.canvas.width=0
    for(const item of sources.values())item.close()
  }
}
