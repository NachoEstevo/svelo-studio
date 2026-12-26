import { geometry, sourceBounds, sourceSize } from './geometry.js'
import { createTarget, createTexture, upload } from './pipeline.js'

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(Error('No se pudo guardar la imagen. Probá con un tamaño menor.'))
      else if (blob.type !== type) reject(Error('Tu navegador no permite exportar a este formato.'))
      else resolve(blob)
    }, type, quality)
  })
}

export async function exportImage(gl, pipeline, source, settings, options = {}) {
  const { type = 'image/jpeg', quality = 0.94, maxEdge = 0 } = options
  const { width, height } = sourceSize(source)
  const view = geometry(width, height, settings)
  const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(view.width, view.height)) : 1
  view.width = Math.max(1, Math.round(view.width * scale))
  view.height = Math.max(1, Math.round(view.height * scale))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const output = document.createElement('canvas')
  output.width = view.width
  output.height = view.height
  const data = output.getContext('2d', { willReadFrequently: true })
  if (!data) throw Error('No hay memoria suficiente para exportar a este tamaño.')

  // The input can exceed MAX_TEXTURE_SIZE. Upload overlapping tiles and render
  // into a separate target to leave the live preview and its histogram untouched.
  const scratch = document.createElement('canvas')
  const ctx = scratch.getContext('2d')
  const texture = createTexture(gl)
  const target = createTarget(gl)
  const halo = settings.clarity ? Math.ceil(Math.min(w, h) * 0.009) + 8 : 5
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const step = Math.min(2048, Math.floor((maxSize - 2 * halo - 4) / Math.SQRT2))
  if (step < 1) throw Error('La imagen supera el tamaño admitido por tu GPU.')
  try {
    for (let y = 0; y < view.height; y += step) {
      for (let x = 0; x < view.width; x += step) {
        const tile = { x, y, w: Math.min(step, view.width - x), h: Math.min(step, view.height - y) }
        const rect = sourceBounds(view, tile, w, h, halo)
        if (rect.w > maxSize || rect.h > maxSize) throw Error('La región supera el tamaño admitido por tu GPU.')
        scratch.width = rect.w
        scratch.height = rect.h
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(source, -rect.x, -rect.y, w, h)
        upload(gl, texture, scratch)
        target.bind(tile.w, tile.h)
        pipeline.draw(texture, settings, view, { ...rect, width: w, height: h }, tile, { readback: true })
        const bytes = target.read()
        data.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), tile.w, tile.h), x, y)
        if (x + step < view.width || y + step < view.height) {
          await new Promise(resolve => setTimeout(resolve, 0))
        }
      }
    }
    return await encode(output, type, quality)
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    target.dispose()
    gl.deleteTexture(texture)
    scratch.width = output.width = 0
  }
}
