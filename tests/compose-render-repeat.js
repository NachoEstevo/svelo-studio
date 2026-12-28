import {createCompositor} from '../render/compose/index.js'
import {createLayer} from '../lib/compose/document-layer.js'

function sheet(width,height){
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas.getContext('2d',{willReadFrequently:false})
}
const pixels=ctx=>ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data
function difference(a,b){
  let sum=0,peak=0,outliers=0
  for(let i=0;i<a.length;i++){
    const delta=Math.abs(a[i]-b[i])
    peak=Math.max(peak,delta)
    sum+=delta
    if(delta>8)outliers++
  }
  return {peak,mean:sum/a.length,outliers}
}

// Independent, full-frame reference for masks and transforms. Construct the
// matrix directly and rebuild the entire stack with no tiles or caches.
function reference(doc,sources,view){
  const ctx=sheet(view.width,view.height),plane=sheet(view.width,view.height)
  const sx=view.width/doc.width,sy=view.height/doc.height
  for(const item of doc.layers){
    const {x,y,rotation,scale,width,height,flipX,flipY}=item
    const rad=rotation*Math.PI/180
    const u=scale*(flipX?-1:1),v=scale*(flipY?-1:1)
    const a=Math.cos(rad)*u*sx,b=Math.sin(rad)*u*sy
    const c=-Math.sin(rad)*v*sx,d=Math.cos(rad)*v*sy
    const select=item.mask?plane:ctx
    if(item.mask){
      plane.resetTransform()
      plane.clearRect(0,0,view.width,view.height)
      plane.globalCompositeOperation='source-over'
    }
    ctx.globalAlpha=item.opacity
    ctx.globalCompositeOperation=item.blend
    select.imageSmoothingQuality='high'
    select.setTransform(a,b,c,d,x*sx-width*a/2-height*c/2,y*sy-width*b/2-height*d/2)
    if(item.asset)select.drawImage(sources.get(item.asset),0,0,width,height)
    else{
      select.fillStyle=item.color
      select.fillRect(0,0,width,height)
    }
    if(item.mask){
      plane.globalCompositeOperation='destination-in'
      plane.drawImage(sources.get(item.mask),0,0,width,height)
      ctx.resetTransform()
      ctx.drawImage(plane.canvas,0,0)
    }
  }
  return pixels(ctx)
}

export async function repeatability(check,log){
  const asset=new Blob(['asset'],{type:'image/png'})
  const mask=new Blob(['mask'],{type:'image/png'})
  const patch=sheet(92,58)
  const colors=patch.createLinearGradient(5,4,87,54)
  colors.addColorStop(0,'#07aa88')
  colors.addColorStop(1,'#cc7f45')
  patch.fillStyle=colors
  patch.fillRect(0,0,92,58)
  const matte=sheet(48,33)
  matte.fillStyle='rgba(0,0,0,.72)'
  matte.beginPath()
  matte.ellipse(23,16,22,13,-.2,0,Math.PI*2)
  matte.fill()
  const sources=new Map([[asset,await createImageBitmap(patch.canvas)],[mask,await createImageBitmap(matte.canvas)]])
  const width=291,height=207
  const ctx=sheet(width,height),api=createCompositor(ctx.canvas)
  const bottom=createLayer('fill',{width,height,color:'#164669'})
  const layers=[bottom]
  const blends=['multiply','screen','source-over','overlay','soft-light']
  for(let i=1;i<=17;i++){
    const image=i%5!==0
    layers.push(createLayer(image?'image':'fill',{
      width:92,height:58,x:(i*89)%336-23,y:(i*53)%250-28,
      rotation:37.5*i,flipX:i%2===0,flipY:i%3===0,
      scale:.23+i/11,opacity:.62,blend:blends[i%5],
      ...(image?{asset}:{color:'#d74d71'}),mask:i%2?mask:null
    }))
  }
  const view={width:382,height:268}
  const doc={width,height,layers,activeId:layers.at(-1).id}
  function draw(snapshot,dimensions=view){
    api.draw(snapshot,sources,dimensions)
    return pixels(ctx)
  }
  try{
    const expected=reference(doc,sources,view)
    const actual=draw(doc)
    const delta=difference(expected,actual)
    function stable(label,a,b){
      const change=difference(a,b)
      log(label+' · mean '+change.mean.toFixed(4)+' · peak '+change.peak)
      check(label,change.mean<.01&&change.peak<=5)
    }
    log('Full-frame reference · mean '+delta.mean.toFixed(4)+' · peak '+delta.peak)
    check('Independent reference for 18 blended layers',delta.mean<.05&&delta.outliers<actual.length*.0005)
    stable('Cached repaint',actual,draw(doc))
    stable('Change active layer',actual,draw({...doc,activeId:bottom.id}))
    draw(doc,{width:97,height:69})
    stable('Resize and return',actual,draw(doc))

    const styled={...doc,layers:[...layers,
      createLayer('adjustment',{contrast:-5,saturation:22}),
      createLayer('text',{x:145,y:100,text:'Svelo',size:56,style:{strokeWidth:2,shadowOpacity:.6}})
    ]}
    async function flatten(){
      const output=await api.exportImage(styled,sources)
      const img=await createImageBitmap(output)
      const raster=sheet(width,height)
      raster.drawImage(img,0,0)
      img.close()
      return pixels(raster)
    }
    const original=await flatten()
    draw(doc,{width:576,height:415})
    const repeated=await flatten()
    stable('Repeated PNG after preview changes',original,repeated)
  }finally{
    api.dispose()
    ctx.canvas.width=0
    for(const item of sources.values())item.close()
  }
}
