import {copySettings} from '../lib/edit-media.js'
import {createDisplay} from './display.js'
import {bakeColor} from './bake.js'
import {workingP3} from './cube.js'
import { createEngine } from '../engine/index.js'
import { geometry, sourceSize } from './geometry.js'
import { createPipeline, createTarget, createTexture, upload } from './pipeline.js'
import { createWindow } from './window.js'

export async function createRenderer(canvas) {
  const engine = await createEngine()
  const gl = canvas.getContext('webgl2', {
    preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false, depth: false,
  })
  if (!gl) throw Error('Enable hardware acceleration in a browser that supports WebGL 2 to edit photos.')

  const display=createDisplay(gl)
  const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const highPrecision=!!gl.getExtension('EXT_color_buffer_float')&&typeof CompressionStream!=='undefined'
  let pipeline,texture,preview,patch,zoom,input,original,frame
  function restore(){
    display.restore()
    if(highPrecision)gl.getExtension('EXT_color_buffer_float')
    pipeline=createPipeline(gl,engine)
    texture=createTexture(gl)
    preview=createTarget(gl)
    patch=createTarget(gl)
    zoom=createWindow(gl,limit)
    input=original=frame=null
  }
  restore()

  function setSource(image, fullSize) {
    const { width, height } = sourceSize(image)
    if (!width || !height) throw Error('Unable to open this photo.')
    if (Math.max(width, height) > limit) throw Error('The preview exceeds the maximum size supported by your GPU.')
    // ImageBitmap ignores WebGL's unpack flags and often arrives premultiplied.
    // Normalize it through Canvas2D once so PNG edges match the exported image.
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
      const normalized = document.createElement('canvas')
      normalized.width = width
      normalized.height = height
      normalized.getContext('2d').drawImage(image, 0, 0)
      upload(gl, texture, normalized)
      normalized.width = 0
    } else upload(gl, texture, image)
    input = { scene:image.scene,p3:image.p3,sensor:image.scene?(fullSize||image):null, width, height, x: 0, y: 0, w: width, h: height }
    original = fullSize
    frame = null
    zoom.reset()
  }

  function draw(settings = {}, options = {}) {
    if (!input) return
    if (gl.isContextLost()) throw Error('The graphics context was lost. Reload the page.')
    const region = original && options.viewport && !options.uncropped
      ? zoom.prepare(original, settings, options.viewport, input) : null
    if(region){
      region.input.scene=input.scene
      region.input.p3=input.p3
      region.input.sensor=input.sensor
    }
    const view = region?.view ?? geometry(input.width, input.height, settings, options.uncropped)
    const tile = region?.tile ?? { x: 0, y: 0, w: view.width, h: view.height }
    if (canvas.width !== tile.w) canvas.width = tile.w
    if (canvas.height !== tile.h) canvas.height = tile.h
    options={...options,screen:true,toP3:display.space==='display-p3'}
    pipeline.draw(region?.texture ?? texture, settings, view, region?.input ?? input, tile, options)
    frame = { settings, options, view, tile, region }
    return region && { x:tile.x / view.width, y:tile.y / view.height, w:tile.w / view.width, h:tile.h / view.height }
  }

  // Picker coordinates are relative to the entire framed photo, even when
  // only the visible part is rendered at native resolution.
  function point(x, y) {
    if (!frame) return [0, 0]
    const { view, tile } = frame
    const column = Math.max(0, Math.min(tile.w - 1, Math.floor(x * view.width) - tile.x))
    const row = Math.max(0, Math.min(tile.h - 1, Math.floor(y * view.height) - tile.y))
    return [column, tile.h - 1 - row]
  }

  function sample(x, y) {
    const rgba = new Uint8Array(4)
    const [column, row] = point(x, y)
    gl.readPixels(column, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
    if(rgba[3]&&rgba[3]<255)for(let i=0;i<3;i++)rgba[i]=Math.min(255,Math.round(rgba[i]*255/rgba[3]))
    return Array.from(rgba)
  }

  // Probe identical pixels on either side of the edit. Drawing just this
  // patch bypasses UI overlays without repainting the visible canvas.
  function samplePatch(x, y, original, baseOnly=false, toP3=false) {
    if (!frame) return null
    const { settings, view, tile, region } = frame
    const column = Math.min(view.width - 1, Math.floor(x * view.width))
    const row = Math.min(view.height - 1, Math.floor(y * view.height))
    const w = Math.min(5, view.width), h = Math.min(5, view.height)
    const left = Math.min(view.width - w, Math.max(0, column - 2))
    const top = Math.min(view.height - h, Math.max(0, row - 2))
    if (left < tile.x || top < tile.y || left+w > tile.x+tile.w || top+h > tile.y+tile.h) return null
    patch.bind(w, h)
    pipeline.draw(region?.texture ?? texture, settings, view, region?.input ?? input,
      {x:left, y:top, w, h}, {readback:true, baseOnly,toP3, split:original ? 1 : 0})
    const pixels = patch.read()
    const rgb = [0, 0, 0]
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 240) continue
      for (let c = 0; c < 3; c++) rgb[c] += pixels[i + c]
      count++
    }
    return count ? rgb.map(v => Math.round(v / count)) : null
  }

  function sampleOriginal(x, y, toP3=false) {
    return samplePatch(x, y, true,false,toP3)
  }

  function inspect(x, y) {
    const wide=display.space==='display-p3'
    const before = samplePatch(x,y,true,false,wide)
    if (!before) return null
    const after = samplePatch(x, y, false,false,wide)
    return after && (wide?{before,after,space:display.space}:{before,after})
  }

  function histogram() {
    // A pan or a clipping overlay must not change the scope of the histogram.
    const clean = frame?.region || frame?.options.detailMask || frame?.options.clipping || frame?.options.proof || frame?.options.rawWarning
    const view = clean ? geometry(input.width, input.height, frame.settings, frame.options.uncropped) : canvas
    const scale = Math.min(1, 512 / Math.max(view.width, view.height))
    const width = Math.max(1, Math.round(view.width * scale))
    const height = Math.max(1, Math.round(view.height * scale))
    preview.bind(width, height)
    if (clean) {
      pipeline.draw(texture, frame.settings, { ...view, width, height }, input, { x:0, y:0, w:width, h:height },{toP3:frame.options.toP3})
    } else {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
    }
    const rgba=preview.read()
    // The display buffer stores premultiplied alpha. An offscreen patch and
    // the opaque RAW camera texture do not need this correction.
    if(!clean&&!input.scene)for(let i=3;i<rgba.length;i+=4){
      if(rgba[i]===255||!rgba[i])continue
      const gain=255/rgba[i]
      for(let j=i-3;j<i;j++)rgba[j]=Math.min(255,Math.round(rgba[j]*gain))
    }
    return engine.histogram(rgba)
  }

  // Render the cached Develop texture without zoom, comparison or warning
  // overlays. The first Compose frame never needs a full sensor readback.
  function composePreview(settings,width,height){
    if(!input?.scene||!highPrecision||Math.max(width,height)>limit)return null
    const surface=document.createElement('canvas')
    surface.width=width
    surface.height=height
    const ctx=surface.getContext('2d',{colorSpace:'display-p3'})
    if(!ctx)return null
    const wide=ctx.getContextAttributes?.().colorSpace==='display-p3'
    const view={...geometry(input.width,input.height,settings),width,height}
    const target=createTarget(gl)
    try{
      target.bind(width,height)
      pipeline.draw(texture,settings,view,input,{x:0,y:0,w:width,h:height},
        {readback:true,preciseGrade:true,toP3:wide})
      const data=new Uint8ClampedArray(target.read().buffer)
      const frame=new ImageData(data,width,height,{colorSpace:wide?'display-p3':'srgb'})
      if(wide&&frame.colorSpace!=='display-p3')return null
      ctx.putImageData(frame,0,0)
      return surface
    }finally{
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      target.dispose()
    }
  }

  function dispose() {
    display.dispose()
    patch.dispose()
    preview.dispose()
    zoom.dispose()
    pipeline.dispose()
    gl.deleteTexture(texture)
  }

  return {
    engine, display, highPrecision, limit, composePreview, restore, setSource, draw, histogram, sample, sampleOriginal, inspect, dispose,
    bakeColor: (settings,space)=>bakeColor(gl,pipeline,engine,settings,highPrecision,input,space),
    sampleBase: (x,y)=>samplePatch(x,y,false,true,workingP3(input,frame?.settings)),
    async exportImage(original, settings, options) {
      // A thumbnail or export belongs to the revision that requested it.
      const snapshot = copySettings(settings)
      const { exportImage } = await import('./export.js')
      return exportImage(gl, pipeline, original, snapshot, options)
    },
  }
}
