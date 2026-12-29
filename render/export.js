import {prepareMasks} from './brush.js'
import {cubes} from '../engine/cube.js'
import {reconstructionHalo} from './reconstruct.js'
import {defaults} from '../lib/settings.js'
import {createTiff16} from '../lib/tiff16.js'
import {createBackgroundPng} from './png-background.js'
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

// Preserve every original sample on a full-size, same-space rewrap. New
// settings opt out by default, including geometry, retouching and local masks.
function unchanged(settings) {
  if (settings.sky) return false
  const base=defaults()
  return Object.keys(settings).every(key=>Object.hasOwn(base,key)&&JSON.stringify(settings[key])===JSON.stringify(base[key]))
}

async function rewrap(encoder,pixels,width,height,{signal,onProgress}) {
  const stride=width*4, rows=Math.max(1,Math.floor(1048576/stride))
  try {
    for (let y=0;y<height;y+=rows) {
      signal?.throwIfAborted()
      const end=Math.min(height,y+rows)
      await encoder.write({x:0,y,w:width,h:end-y},pixels.subarray(y*stride,end*stride))
      onProgress?.(end/height)
      if (end<height) await new Promise(resolve=>setTimeout(resolve,0))
    }
    signal?.throwIfAborted()
    return await encoder.finish()
  } catch (error) {
    encoder.abort()
    throw error
  }
}

export async function exportImage(gl, pipeline, source, settings, options = {}) {
  options.signal?.throwIfAborted()
  if(settings.sky||settings.masks?.some(m=>m.bitmap))await prepareMasks(settings)
  const { type = 'image/jpeg', quality = 0.94, maxEdge = 0 } = options
  const { width, height } = sourceSize(source)
  const view = geometry(width, height, settings)
  const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(view.width, view.height)) : 1
  view.width = Math.max(1, Math.round(view.width * scale))
  view.height = Math.max(1, Math.round(view.height * scale))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const tiff=type==='image/tiff', depth=options.bitDepth??(tiff?16:8), deep=depth===16
  if (![8,16].includes(depth)) throw Error('Unsupported export bit depth.')
  if (deep&&!tiff&&type!=='image/png'||tiff&&!deep) throw Error('Use 16-bit PNG or TIFF for high-precision export.')
  const space=options.colorSpace??'srgb',wide=space==='display-p3'
  if (space!=='srgb'&&!wide) throw Error('Unsupported export color space.')
  if (wide&&!deep) throw Error('Display P3 requires a 16-bit PNG or TIFF export.')
  if (source.raw16&&!source.scene&&!source.raster16&&wide!==(source.colorSpace==='display-p3'))
    throw Error('RAW color space does not match the output.')
  if (source.raster16&&(!(source.raw16 instanceof Uint16Array)||source.raw16.length!==4*width*height||
      source.colorSpace!==(source.p3?'display-p3':'srgb')||source.scene||
      source.process&&source.process!==(source.p3?'p3-16':'rgb16')||source.orientation&&source.orientation!==1))
    throw Error('Inconsistent 16-bit photo data or color space.')
  const createEncoder=()=>tiff
    ?createTiff16(view.width,view.height,space,{ppi:options.ppi,alpha:source.raster16?source.hasAlpha:!source.raw16&&!source.opaque})
    :createPng16(view.width,view.height,space)
  if (deep&&source.raster16&&source.process===(wide?'p3-16':'rgb16')&&space===source.colorSpace&&
      scale===1&&view.width===width&&view.height===height&&unchanged(settings))
    return rewrap(createEncoder(),source.raw16,width,height,options)
  if (deep&&!gl.getExtension('EXT_color_buffer_float')) throw Error('16-bit rendering is unavailable on this GPU.')
  if (deep&&source.raster16&&!gl.getExtension('EXT_texture_norm16')&&!gl.getExtension('OES_texture_float_linear'))
    throw Error('This GPU cannot filter the original 16-bit samples at full precision.')
  const output = document.createElement('canvas')
  output.width = deep?1:view.width
  output.height = deep?1:view.height
  const data = output.getContext('2d', { willReadFrequently: true })
  if (!data) throw Error('There isn’t enough memory to export at this size.')

  // The input can exceed MAX_TEXTURE_SIZE. Upload overlapping tiles and render
  // into a separate target to leave the live preview and its histogram untouched.
  const scratch = document.createElement('canvas')
  // Keep an sRGB photo in sRGB through the grade, even for P3 delivery.
  // Untagged LUTs retain the original 8-bit export interpretation.
  const table=settings.lutId&&cubes.get(settings.lutId)
  scratch.p3=!!(source.p3||wide&&table&&!table.space)&&!source.raw16
  const inputP3=source.p3||scratch.p3||source.raw16&&!source.scene&&!source.raster16&&wide
  // At native size, use the same color decode as direct WebGL uploads and
  // the zoom window. A one-level difference can change a patch's donor.
  const image=source instanceof HTMLImageElement
  const ctx=scratch.getContext('2d',scratch.p3?{colorSpace:'display-p3',willReadFrequently:true}:
    image&&scale===1?{willReadFrequently:true}:{})
  if(scratch.p3&&ctx?.getContextAttributes?.().colorSpace!=='display-p3') {
    throw Error('Display P3 is unavailable in this browser.')
  }
  if (scale<1&&image) {
    // Chromium can reuse a previous draw's decode scale. Read one native
    // pixel first so earlier export sizes cannot change the next resize.
    scratch.width=scratch.height=1
    ctx.drawImage(source,0,0)
    ctx.getImageData(0,0,1,1)
  }
  const detailHalo = settings.clarity ? Math.ceil(Math.min(w, h) * 0.009) + 8 :
    source.scene && settings.rawDetail && settings.noiseScale ? 7 : 5
  const halo = source.scene && settings.reconstruction ? Math.max(detailHalo,reconstructionHalo) : detailHalo
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const step = Math.min(deep?768:2048, Math.floor((maxSize - 2 * halo - 4) / Math.SQRT2))
  if (step < 1) throw Error('The image exceeds your GPU’s maximum size.')
  const rows=deep?Math.max(1,Math.min(step,Math.floor(16777216/(view.width*8+1)))):step
  const total=Math.ceil(view.height/rows)*Math.ceil(view.width/step)
  const texture = createTexture(gl)
  const target = createTarget(gl,deep)
  let encoder
  let completed=0
  try {
    // Rewrap above borrows subarrays of the original. Only readback tiles
    // created by this export can be transferred to a background encoder.
    const background=deep&&!tiff&&options.background===true
    if (deep) encoder=background?createBackgroundPng(view.width,view.height,space,options.signal):createEncoder()
    for (let y = 0; y < view.height; y += rows) {
      for (let x = 0; x < view.width; x += step) {
        options.signal?.throwIfAborted()
        const tile = { x, y, w: Math.min(step, view.width - x), h: Math.min(rows, view.height - y) }
        const rect = sourceBounds(view, tile, w, h, halo)
        if (rect.w > maxSize || rect.h > maxSize) throw Error('The export tile exceeds your GPU’s maximum size.')
        if(source.raw16) uploadRaw(gl,texture,source,rect,w,h)
        else {
          scratch.width = rect.w
          scratch.height = rect.h
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(source, -rect.x, -rect.y, w, h)
          upload(gl, texture, scratch)
        }
        target.bind(tile.w, tile.h)
        pipeline.draw(texture, settings, view, { ...rect, width: w, height: h,scene:source.scene,p3:inputP3,sensor:source }, tile, { exporting:true,readback:true,preciseGrade:deep,toP3:wide })
        const bytes = target.read()
        if(deep)await encoder.write(tile,bytes)
        else data.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), tile.w, tile.h), x, y)
        options.onProgress?.(++completed/total)
        if (!background&&(x + step < view.width || y + rows < view.height)) {
          await new Promise(resolve => setTimeout(resolve, 0))
        }
      }
    }
    options.signal?.throwIfAborted()
    return deep?await encoder.finish():await encode(output, type, quality)
  } catch(error) {
    encoder?.abort()
    throw error
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    target.dispose()
    gl.deleteTexture(texture)
    scratch.width = output.width = 0
  }
}
