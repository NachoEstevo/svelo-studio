import {createRenderer} from '../render/index.js'
import {plot} from '../ui/histogram.js'
import {$} from '../ui/shell.js'

function scaled(image,maxEdge) {
  const scale=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight))
  if(scale===1) return image
  const out=document.createElement('canvas')
  out.width=Math.max(1,Math.round(image.naturalWidth*scale))
  out.height=Math.max(1,Math.round(image.naturalHeight*scale))
  const paint=out.getContext('2d')
  paint.imageSmoothingQuality='high'
  paint.drawImage(image,0,0,out.width,out.height)
  return out
}

export async function decode(blob) {
  const image=new Image()
  image.src=URL.createObjectURL(blob)
  try {
    await image.decode()
    return image
  } finally { URL.revokeObjectURL(image.src) }
}

export function connectPreview(ctx,renderer,library) {
  const pending=new Map()
  let frame=0,histogramTimer,original,proxy,full=false,lastSize
  const presetCanvas=document.createElement('canvas')
  let presetRenderer

  function setResolution(zoom) {
    if(!original) return
    const width=original.naturalWidth,height=original.naturalHeight
    const large=!!zoom&&original!==proxy&&Math.max(width,height)<=8192&&width*height<=36e6
    if(zoom&&!large&&original!==proxy) ctx.notify('Vista ampliada sobre la previsualización. Se exporta el original.')
    if(large===full) return
    renderer.setSource(large?original:proxy)
    full=large
    draw()
  }

  function setImage(image) {
    const small=scaled(image,2560)
    renderer.setSource(small)
    original=image
    proxy=small
    full=false
    renderer.draw()
    ctx.originalBins=ctx.bins=renderer.histogram()
  }

  // A synchronous GPU readback on every pointer event blocks slider motion.
  // Sample the latest completed view at most 12 times per second instead.
  function updateHistogram() {
    histogramTimer=null
    if(ctx.mode!=='edit'||ctx.clipping||ctx.before||ctx.compare) return
    try {
      ctx.bins=renderer.histogram()
      plot(ctx.bins)
    }catch(error){ctx.notify(error.message)}
  }

  function render() {
    frame=0
    if(!ctx.photo) return
    const crop=ctx.mode==='crop',mask=ctx.mode==='masks'
    try {
      renderer.draw(ctx.s,{
        uncropped:crop,split:ctx.before?1:ctx.compare?ctx.split:0,
        clipping:ctx.clipping&&!ctx.before,maskOverlay:mask&&ctx.showMask?ctx.maskIndex:-1,
      })
      const size=$('preview').width+'x'+$('preview').height
      if(size!==lastSize){ctx.view.layout();lastSize=size}
      else ctx.view.sync()
      if(ctx.mode==='edit'&&!histogramTimer) histogramTimer=setTimeout(updateHistogram,84)
    }catch(e){ctx.notify(e.message)}
  }
  function draw(){
    if(!frame) frame=requestAnimationFrame(render)
  }
  function thumb() {
    const photo=ctx.photo,source=proxy,revision=photo.data.history[photo.data.cursor]
    clearTimeout(pending.get(photo))
    const timer=setTimeout(async()=>{
      pending.delete(photo)
      try {
        const blob=await renderer.exportImage(source,revision.settings,{type:'image/jpeg',quality:.88,maxEdge:300})
        if(photo.data.history[photo.data.cursor]!==revision) return
        await library.updateThumb(photo,blob)
        const img=$('thumb-'+photo.id)
        if(img) img.src=photo.thumb
      } catch(e) { console.warn(e) }
    },350)
    pending.set(photo,timer)
  }
  async function previewStyles(presets,canvases,list) {
    try {
      presetRenderer??=createRenderer(presetCanvas)
      const small=await presetRenderer
      if(!list.isConnected) return
      small.setSource(scaled(original,440))
      for(const [index,[,style]] of presets.entries()){
        if(!list.isConnected) break
        const {crop,rotation,flipX,flipY,straighten}=ctx.s
        small.draw({...style,crop,rotation,flipX,flipY,straighten})
        const c=canvases[index].getContext('2d')
        const scale=Math.max(240/presetCanvas.width,144/presetCanvas.height)
        const w=presetCanvas.width*scale,h=presetCanvas.height*scale
        c.drawImage(presetCanvas,(240-w)/2,(144-h)/2,w,h)
        if(index%2) await new Promise(requestAnimationFrame)
      }
    }catch(e){ctx.notify(e.message)}
  }
  return {draw,setImage,setResolution,thumb,previewStyles,
    exportPhoto:options=>renderer.exportImage(original,ctx.s,options)}
}
