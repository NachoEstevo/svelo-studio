import {selectionSource} from './selection-source.js'
import {snapWire} from './wire-snap.js'
import {wireSignal} from './wire-signal.js'
import {copySettings} from './edit-media.js'
import {oklch} from './points.js'
import {exportSource} from './wide-raw.js'
import {rasterProxy} from './raster.js'
import {autoRawDetail} from './raw-detail.js'
import {pickedBalance} from './camera-neutral.js'
import {refinement} from './refine.js'
import {loadPhoto} from './library.js'
import {p3Context} from '../render/p3.js'
import {workingP3} from '../render/cube.js'
import {sceneProxy} from './raw-scene.js'
import {showMeter} from '../ui/raw.js'
import {masksReady,prepareMasks} from '../render/brush.js'
import {createRenderer} from '../render/index.js'
import {readSample} from '../ui/inspector.js'
import {plot} from '../ui/histogram.js'
import {$} from '../ui/shell.js'

function scaled(image,maxEdge) {
  if(image.raster16)return rasterProxy(image.rasterProxy??image,maxEdge)
  if(image.scene)return sceneProxy(image.sceneProxy??image,maxEdge)
  const scale=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight))
  if(scale===1) return image
  const out=document.createElement('canvas')
  out.width=Math.max(1,Math.round(image.naturalWidth*scale))
  out.height=Math.max(1,Math.round(image.naturalHeight*scale))
  out.p3=image.p3
  const paint=out.p3?p3Context(out):out.getContext('2d')
  paint.imageSmoothingQuality='high'
  paint.drawImage(image,0,0,out.width,out.height)
  return out
}

export function connectPreview(ctx,renderer,library) {
  const pending=new Map()
  let development
  let frame=0,histogramTimer,original,proxy,viewport,lastSize
  const canvas=$('preview')
  const presetCanvas=document.createElement('canvas')
  let presetRenderer,lost=false,lastReading,meterKey
  function meter(){
    if(!proxy?.scene||!renderer.engine.sceneMeter)return
    const s=ctx.s
    const key=[s.exposure,s.cameraProfile,s.hueSatMap,s.profileExposure,s.kelvin,s.wbTint,s.temperature,s.tint,s.calibration,s.rolloff,s.contrast,s.highlights,s.shadows,s.whites,s.blacks].join()
    if(key!==meterKey){
      lastReading=renderer.engine.sceneMeter(proxy,s)
      meterKey=key
    }
    return lastReading
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    lost=true
    clearTimeout(histogramTimer)
    histogramTimer=null
    ctx.notify('Graphics paused. Waiting for the browser to restore the preview.',8000)
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    try {
      renderer.restore()
      if(original)renderer.setSource(proxy,proxy===original?null:original)
      lost=false
      draw()
      ctx.notify('Preview restored.')
    }catch(error){ctx.notify('Could not restore the preview. Reload the studio.',9000)}
  })

  function setResolution(zoom,area) {
    if(!original) return
    let next=null
    if(zoom&&area&&area.width>0&&area.height>0) {
      const {left,top,width,height,sw,sh}=area
      next={x:left/width,y:top/height,w:Math.min(1,sw/width),h:Math.min(1,sh/height)}
    }
    if(next===viewport || next&&viewport&&Object.keys(next).every(k=>next[k]===viewport[k])) return
    viewport=next
    draw()
  }

  function placeCanvas(region) {
    const {x=0,y=0,w=1,h=1}=region||{}
    const style=canvas.style
    style.left=x*100+'%'
    style.top=y*100+'%'
    style.width=w*100+'%'
    style.height=h*100+'%'
  }

  function setImage(image) {
    const small=scaled(image,Math.min(2560,renderer.limit))
    renderer.setSource(small,small===image?null:image)
    development?.cancel()
    development=null
    ctx.rawStatus=''
    meterKey=null
    ctx.scene=image.scene
    ctx.workingP3=!!(image.scene||image.p3)
    original=image
    proxy=small
    viewport=null
    placeCanvas(null)
    renderer.draw({cameraProfile:image.scene?.beforeProfile,hueSatMap:image.scene?.beforeHueSatMap})
    ctx.originalBins=ctx.bins=renderer.histogram()
  }

  function refine() {
    if(!original.rawPreview)return
    const {photo}=ctx
    development=refinement(
      signal=>original.refineRaw?.(signal) ?? loadPhoto(library,photo,{signal}),
      image=>{
        if(photo.width!==image.naturalWidth||photo.height!==image.naturalHeight)throw Error('Inconsistent RAW dimensions.')
        image.scene.beforeProfile=original.scene.beforeProfile
        image.scene.beforeHueSatMap=original.scene.beforeHueSatMap
        const small=scaled(image,Math.min(2560,renderer.limit))
        if(!lost)renderer.setSource(small,image)
        original=image
        proxy=small
        ctx.scene=image.scene
        meterKey=null
        draw()
        thumb()
      },
      (label,error)=>{
        ctx.rawStatus=label
        if($('raw-status'))$('raw-status').textContent=label||'Scene linear'
        if(error)ctx.notify('Preview only. Export will retry full development. '+error.message,7000)
      })
  }

  // A synchronous GPU readback on every pointer event blocks slider motion.
  // Sample the latest completed view at most 12 times per second instead.
  function updateHistogram() {
    histogramTimer=null
    if(ctx.mode!=='edit') return
    try {
      if(ctx.probe) readSample(renderer,ctx.probe)
      if(ctx.before||ctx.compare) return
      ctx.bins=renderer.histogram()
      plot(ctx.bins)
      showMeter(ctx)
    }catch(error){ctx.notify(error.message)}
  }

  // Undo after a reload or a long batch can bring back a bitmap that is no
  // longer cached. A later history step or photo takes precedence while decoding.
  let loadingMasks
  function render() {
    frame=0
    if(lost||!ctx.photo) return
    const settings=ctx.s
    if(!masksReady(settings)){
      if(loadingMasks!==settings){
        loadingMasks=settings
        prepareMasks(settings).then(()=>{
          if(ctx.s===settings)draw()
        }).catch(error=>{
          if(ctx.s===settings)ctx.notify(error.message)
        }).finally(()=>{if(loadingMasks===settings)loadingMasks=null})
      }
      return
    }
    const crop=ctx.mode==='crop',mask=ctx.mode==='masks'
    try {
      // A tight crop may need more source detail even in Fit mode.
      // Keep suggested removals out of history, thumbnails and exports.
      const look=ctx.wirePreview?{...settings,heals:settings.heals.concat(ctx.wirePreview)}:settings
      const region=renderer.draw(look,{
        viewport:viewport??{x:0,y:0,w:1,h:1},
        proof:!ctx.before&&ctx.proof,
        detailMask:ctx.detailMask&&ctx.mode==='edit'&&!ctx.before&&!ctx.compare,
        rawWarning:ctx.rawWarning&&ctx.mode==='edit'&&!ctx.before&&!ctx.compare,
        rangeView:ctx.mode==='point'&&ctx.showRange&&!ctx.before?ctx.pointIndex:-1,
        uncropped:crop,split:ctx.before?1:ctx.compare?ctx.split:0,
        clipping:ctx.before?0:ctx.clipping,
        selectionStyle:ctx.selectionStyle,
        maskOverlay:mask&&ctx.showMask&&ctx.s.masks[ctx.maskIndex]?.enabled&&!ctx.before?ctx.maskIndex:-1,
      })
      placeCanvas(region)
      const size=canvas.width+'x'+canvas.height
      if(size!==lastSize){ctx.view.layout();lastSize=size}
      else ctx.view.sync()
      if(ctx.mode==='edit'&&!histogramTimer) histogramTimer=setTimeout(updateHistogram,84)
    }catch(e){ctx.notify(e.message)}
  }
  function draw(){
    const wide=workingP3(proxy,ctx.s)
    if(ctx.workingP3!==wide){
      ctx.workingP3=wide
      ctx.refreshProof?.()
    }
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
        if(img&&library.photos.includes(photo)) img.src=photo.thumb
      } catch(e) { console.warn(e) }
    },photo.thumbDirty?0:350)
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
        const {cameraProfile,hueSatMap,profileLook,profileTone,profileExposure,rawDetail,crop,rotation,flipX,flipY,straighten}=ctx.s
        small.draw({...style,cameraProfile,hueSatMap,profileLook,profileTone,profileExposure,rawDetail,crop,rotation,flipX,flipY,straighten})
        const c=canvases[index].getContext('2d')
        const scale=Math.max(240/presetCanvas.width,144/presetCanvas.height)
        const w=presetCanvas.width*scale,h=presetCanvas.height*scale
        c.drawImage(presetCanvas,(240-w)/2,(144-h)/2,w,h)
        if(index%2) await new Promise(requestAnimationFrame)
      }
    }catch(e){ctx.notify(e.message)}
  }
  const matchPreview=(settings,signal)=>renderer.exportImage(proxy,settings,{maxEdge:720,type:'image/png',signal})
  const maskSource=(kind,signal)=>selectionSource(renderer,proxy,ctx.s,kind,signal)
  function fitWire(mark,snap=false) {
    if(snap)Object.assign(mark,snapWire(mark,original))
    const signal=wireSignal(mark,original)
    if(signal)mark.wireSignal=signal
    else delete mark.wireSignal
  }

  function maskColor({x,y}){
    const crop=ctx.s.crop
    const p3=!!(proxy?.scene||proxy?.p3)
    const rgb=renderer.sampleOriginal((x-crop.x)/crop.w,(y-crop.y)/crop.h,p3)
    return rgb&&oklch(rgb,p3?'display-p3':'srgb')
  }

  function fullSource(signal) {
    return original.rawPreview?development.full(signal):original
  }

  async function exportPhoto(options) {
    const settings=copySettings(ctx.s)
    const id=ctx.photo.id
    const source=await exportSource(await fullSource(options.signal),options,library,id)
    return renderer.exportImage(source,settings,options)
  }
  const wide=document.createElement('canvas').getContext('2d',{colorSpace:'display-p3'})
    ?.getContextAttributes?.().colorSpace==='display-p3'
  const pickRaw=(x,y)=>pickedBalance(ctx.engine,original,ctx.s,x,y)
  const autoDetail=async()=>autoRawDetail(renderer.engine,await fullSource())
  return {wide,meter,autoDetail,matchPreview,maskSource,maskColor,draw,setImage,setResolution,thumb,previewStyles,pickRaw,
    refine,fitWire,fullSource,exportPhoto,composePreview:renderer.composePreview}
}
