import { createEngine } from '../engine/index.js'
import { geometry, sourceSize } from './geometry.js'
import { createPipeline, createTarget, createTexture, upload } from './pipeline.js'
import { exportImage } from './export.js'

export async function createRenderer(canvas) {
  const engine = await createEngine()
  const gl = canvas.getContext('webgl2', {
    preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false, depth: false,
  })
  if (!gl) throw Error('Necesitás un navegador con WebGL 2 y aceleración gráfica para editar fotos.')

  const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const pipeline = createPipeline(gl, engine)
  const texture = createTexture(gl)
  const preview = createTarget(gl)
  let input

  function setSource(image) {
    const { width, height } = sourceSize(image)
    if (!width || !height) throw Error('No se pudo abrir la foto.')
    if (Math.max(width, height) > limit) throw Error('La vista previa supera el tamaño admitido por tu GPU.')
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
    input = { width, height, x: 0, y: 0, w: width, h: height }
  }

  function draw(settings = {}, options = {}) {
    if (!input) return
    if (gl.isContextLost()) throw Error('Se perdió la conexión con la GPU. Recargá la página.')
    const view = geometry(input.width, input.height, settings, options.uncropped)
    if (canvas.width !== view.width) canvas.width = view.width
    if (canvas.height !== view.height) canvas.height = view.height
    const tile = { x: 0, y: 0, w: view.width, h: view.height }
    pipeline.draw(texture, settings, view, input, tile, options)
  }

  function sample(x, y) {
    const rgba = new Uint8Array(4)
    const column = Math.max(0, Math.min(canvas.width - 1, Math.floor(x * canvas.width)))
    const row = Math.max(0, Math.min(canvas.height - 1, Math.floor(y * canvas.height)))
    gl.readPixels(column, canvas.height - 1 - row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
    return Array.from(rgba)
  }

  function sampleOriginal(settings, x, y) {
    // Reuse the active transform, bypassing all color and local corrections.
    draw(settings, { split: 1 })
    const w = Math.min(canvas.width, 5), h = Math.min(canvas.height, 5)
    const left = Math.min(canvas.width - w, Math.max(0, Math.floor(x * canvas.width - w / 2)))
    const bottom = Math.min(canvas.height - h, Math.max(0, Math.floor((1 - y) * canvas.height - h / 2)))
    const pixels = new Uint8Array(4 * w * h)
    gl.readPixels(left, bottom, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    draw(settings)
    const rgb = [0, 0, 0]
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 240) continue
      for (let c = 0; c < 3; c++) rgb[c] += pixels[i + c]
      count++
    }
    return count ? rgb.map(v => Math.round(v / count)) : null
  }

  function histogram() {
    const scale = Math.min(1, 512 / Math.max(canvas.width, canvas.height))
    const width = Math.max(1, Math.round(canvas.width * scale))
    const height = Math.max(1, Math.round(canvas.height * scale))
    preview.bind(width, height)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
    return engine.histogram(preview.read())
  }

  function dispose() {
    preview.dispose()
    pipeline.dispose()
    gl.deleteTexture(texture)
  }

  return {
    engine, setSource, draw, histogram, sample, sampleOriginal, dispose,
    exportImage: (original, settings, options) => exportImage(gl, pipeline, original, structuredClone(settings), options),
  }
}
