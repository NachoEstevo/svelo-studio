// Width and height describe the entire resampled source. Rect is a tile of it.
export function uploadRaw(gl, texture, image, rect, width = image.naturalWidth || image.width, height = image.naturalHeight || image.height) {
  const {x=0, y=0, w=width, h=height} = rect ?? {}
  const native = width === (image.naturalWidth || image.width) && height === (image.naturalHeight || image.height)
  const ext = gl.getExtension('EXT_texture_norm16')
  gl.bindTexture(gl.TEXTURE_2D, texture)
  if (native && ext) {
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width)
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, ext.RGBA16_EXT, w, h, 0, gl.RGBA, gl.UNSIGNED_SHORT,
        image.raw16, (y * width + x) * 4)
    } finally { gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0) }
  } else {
    // Keep the reduced scene path at the same precision as its fit proxy.
    const integer = image.scene && ext
    const format = integer ? ext.RGBA16_EXT : gl.RGBA16F
    const type = integer ? gl.UNSIGNED_SHORT : gl.FLOAT
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null)
    // Keep the temporary upload below a few MiB on large sensor files.
    const rows = Math.max(1, Math.min(h, Math.floor(262144 / w)))
    const buffer = integer ? new Uint16Array(w * rows * 4) : new Float32Array(w * rows * 4)
    for (let i = 0; i < h; i += rows) {
      const count = Math.min(rows, h - i)
      if (native) {
        for (let j = 0; j < count; j++) {
          const from = ((y + i + j) * width + x) * 4
          for (let k = 0; k < w * 4; k++) buffer[j * w * 4 + k] = image.raw16[from + k] / 65535
        }
      } else resampleRaw(image, width, height, x, y + i, w, count, buffer)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i, w, count, gl.RGBA, type, buffer)
    }
  }
  if (gl.getError() !== gl.NO_ERROR) throw Error('Unable to upload the 16-bit RAW tile.')
}

// Box-filter directly in the source domain. Pixel footprints are global so
// two neighboring tiles always integrate the same coverage along their edge.
export function resampleRaw(image, width, height, x, y, w, h, target) {
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height
  const sx = iw / width, sy = ih / height
  const integer = target instanceof Uint16Array
  const scale = 1 / ((integer ? 1 : 65535) * sx * sy)
  const rounding = integer ? .5 : 0
  const source = image.raw16
  let offset = 0
  for (let row = y; row < y + h; row++) {
    const top = row * sy, bottom = Math.min(ih, (row+1)*sy)
    for (let col = x; col < x + w; col++) {
      const left = col * sx, right = Math.min(iw, (col+1)*sx)
      let r = 0, g = 0, b = 0
      for (let j = Math.floor(top); j < bottom; j++) {
        const dy = Math.min(bottom,j+1) - Math.max(top,j)
        for (let i = Math.floor(left); i < right; i++) {
          const weight = dy * (Math.min(right,i+1) - Math.max(left,i))
          const at = (j * iw + i) * 4
          r += weight * source[at]
          g += weight * source[at+1]
          b += weight * source[at+2]
        }
      }
      target[offset++] = r * scale + rounding
      target[offset++] = g * scale + rounding
      target[offset++] = b * scale + rounding
      target[offset++] = integer ? 65535 : 1
    }
  }
}
