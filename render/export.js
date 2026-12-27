import {prepareMasks} from './brush.js'
import {createPng16} from '../lib/png16.js'
import {uploadRaw} from '../lib/raw-upload.js'
import { geometry, sourceBounds, sourceSize } from './geometry.js'
import { createTarget, createTexture, upload } from './pipeline.js'

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(Error('Unable to save the image. Try a smaller size.'))
      else if (blob.type !== type) reject(Error('Your browser can’t export this file format.'))
      else resolve(blob)
    }, type, quality)
  })
}

export async function exportImage(gl, pipeline, source, settings, options = {}) {
  if(settings.masks?.some(m=>m.bitmap))await prepareMasks(settings)
  const { type = 'image/jpeg', quality = 0.94, maxEdge = 0 } = options
  const { width, height } = sourceSize(source)
  const view = geometry(width, height, settings)
  const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(view.width, view.height)) : 1
  view.width = Math.max(1, Math.round(view.width * scale))
  view.height = Math.max(1, Math.round(view.height * scale))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const deep=options.bitDepth===16&&type==='image/png'
  if(deep&&!gl.getExtension('EXT_color_buffer_float'))throw Error('16-bit rendering is unavailable on this GPU.')
  const wide=options.colorSpace==='display-p3'
  if(wide&&!deep)throw Error('Display P3 requires a 16-bit PNG export.')
  if(source.raw16&&!source.scene&&wide!==(source.colorSpace==='display-p3'))throw Error('RAW color space does not match the output.')
  const png=deep?createPng16(view.width,view.height,options.colorSpace):null
  const output = document.createElement('canvas')
  output.width = deep?1:view.width
  output.height = deep?1:view.height
  const data = output.getContext('2d', { willReadFrequently: true })
  if (!data) throw Error('There isn’t enough memory to export at this size.')

  // The input can exceed MAX_TEXTURE_SIZE. Upload overlapping tiles and render
  // into a separate target to leave the live preview and its histogram untouched.
  const scratch = document.createElement('canvas')
  const ctx = scratch.getContext('2d',wide?{colorSpace:'display-p3',willReadFrequently:true}:{})
  if(wide&&!source.raw16&&ctx.getContextAttributes?.().colorSpace!=='display-p3') {
    png.abort()
    throw Error('Display P3 is unavailable in this browser.')
  }
  const texture = createTexture(gl)
  const target = createTarget(gl,deep)
  const halo = settings.clarity ? Math.ceil(Math.min(w, h) * 0.009) + 8 : 5
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const step = Math.min(deep?768:2048, Math.floor((maxSize - 2 * halo - 4) / Math.SQRT2))
  if (step < 1) throw Error('The image exceeds your GPU’s maximum size.')
  const total=Math.ceil(view.height/step)*Math.ceil(view.width/step)
  let completed=0
  try {
    for (let y = 0; y < view.height; y += step) {
      for (let x = 0; x < view.width; x += step) {
        options.signal?.throwIfAborted()
        const tile = { x, y, w: Math.min(step, view.width - x), h: Math.min(step, view.height - y) }
        const rect = sourceBounds(view, tile, w, h, halo)
        if (rect.w > maxSize || rect.h > maxSize) throw Error('The export tile exceeds your GPU’s maximum size.')
        if(source.raw16) uploadRaw(gl,texture,source,rect,w,h)
        else {
          scratch.width = rect.w
          scratch.height = rect.h
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(source, -rect.x, -rect.y, w, h)
          if(wide) {
            // Read P3 bytes explicitly. Browser WebGL uploads from a canvas may convert to sRGB.
            const sourcePixels=ctx.getImageData(0,0,rect.w,rect.h,{colorSpace:'display-p3'})
            if(sourcePixels.colorSpace!=='display-p3')throw Error('Display P3 readback unavailable.')
            gl.bindTexture(gl.TEXTURE_2D,texture)
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,rect.w,rect.h,0,gl.RGBA,gl.UNSIGNED_BYTE,sourcePixels.data)
          } else upload(gl, texture, scratch)
        }
        target.bind(tile.w, tile.h)
        pipeline.draw(texture, settings, view, { ...rect, width: w, height: h,scene:source.scene }, tile, { readback: true,wide,toP3:wide })
        const bytes = target.read()
        if(deep)await png.write(tile,bytes)
        else data.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), tile.w, tile.h), x, y)
        options.onProgress?.(++completed/total)
        if (x + step < view.width || y + step < view.height) {
          await new Promise(resolve => setTimeout(resolve, 0))
        }
      }
    }
    options.signal?.throwIfAborted()
    return deep?await png.finish():await encode(output, type, quality)
  } catch(error) {
    png?.abort()
    throw error
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    target.dispose()
    gl.deleteTexture(texture)
    scratch.width = output.width = 0
  }
}
