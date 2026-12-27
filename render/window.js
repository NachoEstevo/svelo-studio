import {p3Context} from './p3.js'
import {reconstructionHalo} from './reconstruct.js'
import {uploadRaw} from '../lib/raw-upload.js'
import { geometry, sourceBounds, sourceSize } from './geometry.js'
import { createTexture, upload } from './pipeline.js'

// Keep a small margin on each side so short pans need no new texture upload.
function interval(start, span, length, previous, size) {
  const first = start * length
  const last = (start + span) * length
  const extent = Math.min(length, Math.ceil((span * length + 192) / 64) * 64)
  if (extent === size && previous <= first && previous + size >= last) return [previous, size]
  const origin = Math.round((first + last - extent) / 2)
  return [Math.min(length - extent, Math.max(0, origin)), extent]
}

// Preserve native pixel spacing where possible. On unusually wide displays
// and at intermediate zooms, halve the sampling density before exceeding the
// working budget. The fit preview is already available for lower densities.
export function planWindow(source, settings, viewport, proxy, limit, previous) {
  const size = sourceSize(source)
  const view = geometry(size.width, size.height, settings)
  const w = viewport.w * view.width
  const h = viewport.h * view.height
  if (!(w > 0 && h > 0) || !Number.isFinite(w+h) || limit < 512) return null
  let scale = 1
  while ((w*scale+256)*(h*scale+256) > 6e6 || Math.max(w,h)*scale+256 > Math.min(limit*.7,3584)) {
    scale *= .5
  }
  const width = Math.max(1, Math.round(size.width * scale))
  const height = Math.max(1, Math.round(size.height * scale))
  if (width <= proxy.width && height <= proxy.height) return null

  view.width = Math.max(1, Math.round(view.width * scale))
  view.height = Math.max(1, Math.round(view.height * scale))
  const [x,tw] = interval(viewport.x, viewport.w, view.width, previous?.x, previous?.w)
  const [y,th] = interval(viewport.y, viewport.h, view.height, previous?.y, previous?.h)
  const tile = { x, y, w:tw, h:th }
  // Reserve the largest filter footprint even when clarity is currently off.
  const halo = Math.max(Math.ceil(Math.min(width, height) * .009) + 8, source.scene ? reconstructionHalo : 0)
  const rect = sourceBounds(view, tile, width, height, halo)
  if (rect.w > limit || rect.h > limit) return null
  return { view, tile, input:{ ...rect, width, height } }
}

export function createWindow(gl, limit) {
  const texture = createTexture(gl)
  let previous
  function prepare(source, settings, viewport, proxy) {
    const result = planWindow(source, settings, viewport, proxy, limit, previous?.tile)
    if (!result) return null
    const rect = result.input
    const saved = previous?.input
    if (!saved || Object.keys(rect).some(key => rect[key] !== saved[key])) {
      if(source.raw16) {
        uploadRaw(gl,texture,source,rect,rect.width,rect.height)
        previous=result
        return {...result,texture}
      }
      const scratch = document.createElement('canvas')
      scratch.width = rect.w
      scratch.height = rect.h
      scratch.p3=source.p3
      const native=rect.width===sourceSize(source).width
      // Match native-size export when color differences affect patch sampling.
      const ctx=source.p3?p3Context(scratch):scratch.getContext('2d',
        native&&source instanceof HTMLImageElement?{willReadFrequently:true}:{})
      ctx.imageSmoothingQuality = 'high'
      if (native) {
        ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
      } else {
        ctx.drawImage(source, -rect.x, -rect.y, rect.width, rect.height)
      }
      upload(gl, texture, scratch)
      scratch.width = 0
    }
    previous = result
    return { ...result, texture }
  }

  return {
    prepare,
    reset() { previous = null },
    dispose() { gl.deleteTexture(texture) },
  }
}
