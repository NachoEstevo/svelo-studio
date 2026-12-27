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
    const integer = (image.scene || image.raster16) && ext
    const full = image.raster16 && !integer && gl.getExtension('OES_texture_float_linear')
    const format = integer ? ext.RGBA16_EXT : full ? gl.RGBA32F : gl.RGBA16F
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
  if (gl.getError() !== gl.NO_ERROR) throw Error('Unable to upload the 16-bit image tile.')
}

// PNG and TIFF share the sRGB transfer in both supported gamuts. Integrate
// the footprint in linear light. The camera path is already linear.
let rasterTransfer
function transferTables() {
  const linear=new Float64Array(65536), table=new Float64Array(65537)
  for (let i=0;i<65536;i++) {
    const x=i/65535
    linear[i]=x<=.04045?x/12.92:((x+.055)/1.055)**2.4
    table[i]=65535*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
  }
  table[65536]=65535
  function encode(value) {
    const x=Math.min(65535,value*65535), i=Math.floor(x)
    return table[i]+(table[i+1]-table[i])*(x-i)
  }
  return {linear,encode}
}

// A reduced camera pixel spans at least two source columns. Precompute
// fractional edges for each column and integrate the interior at full
// coverage. Keep the same row-major accumulation order and double precision
// as the general filter, including values right on a 16-bit rounding edge.
function cameraRows(source,target,iw,ih,sx,sy,x,y,w,h,scale,rounding) {
  const starts = new Uint32Array(w), ends = new Uint32Array(w)
  const lefts = new Float64Array(w), rights = new Float64Array(w)
  for (let col=0; col<w; col++) {
    const left = (x+col)*sx, right = Math.min(iw,(x+col+1)*sx)
    const first = Math.floor(left), last = Math.ceil(right)-1
    starts[col] = first*4
    ends[col] = last*4
    lefts[col] = first+1-left
    rights[col] = right-last
  }
  let out = 0
  const alpha = rounding ? 65535 : 1
  for (let row=y; row<y+h; row++) {
    const top = row*sy, bottom = Math.min(ih,(row+1)*sy), start = Math.floor(top)
    for (let col=0; col<w; col++) {
      const first = starts[col], last = ends[col], left = lefts[col], right = rights[col]
      let r=0, g=0, b=0
      for (let j=start; j<bottom; j++) {
        const dy = Math.min(bottom,j+1) - Math.max(top,j)
        const a = j*iw*4+first, z = j*iw*4+last
        const lo = dy*left, hi = dy*right
        r += lo*source[a]
        g += lo*source[a+1]
        b += lo*source[a+2]
        for (let k=a+4; k<z; k+=4) {
          r += dy*source[k]
          g += dy*source[k+1]
          b += dy*source[k+2]
        }
        r += hi*source[z]
        g += hi*source[z+1]
        b += hi*source[z+2]
      }
      target[out++] = r*scale + rounding
      target[out++] = g*scale + rounding
      target[out++] = b*scale + rounding
      target[out++] = alpha
    }
  }
}

// Global footprints keep adjacent tiles consistent along their edges.
export function resampleRaw(image, width, height, x, y, w, h, target) {
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height
  const sx = iw / width, sy = ih / height
  const integer = target instanceof Uint16Array
  const scale = 1 / ((integer ? 1 : 65535) * sx * sy)
  const rounding = integer ? .5 : 0
  const source = image.raw16
  const transfer = image.raster16 ? (rasterTransfer??=transferTables()) : null
  const alpha = !!image.hasAlpha
  if (!transfer && !alpha && sx>1) {
    return cameraRows(source,target,iw,ih,sx,sy,x,y,w,h,scale,rounding)
  }
  let offset = 0
  for (let row = y; row < y + h; row++) {
    const top = row * sy, bottom = Math.min(ih, (row+1)*sy)
    for (let col = x; col < x + w; col++) {
      const left = col * sx, right = Math.min(iw, (col+1)*sx)
      let r = 0, g = 0, b = 0, coverage = 0
      for (let j = Math.floor(top); j < bottom; j++) {
        const dy = Math.min(bottom,j+1) - Math.max(top,j)
        for (let i = Math.floor(left); i < right; i++) {
          let weight = dy * (Math.min(right,i+1) - Math.max(left,i))
          const at = (j * iw + i) * 4
          if (alpha) {
            weight *= source[at+3]
            coverage += weight
          }
          if (transfer) {
            r += weight * transfer.linear[source[at]]
            g += weight * transfer.linear[source[at+1]]
            b += weight * transfer.linear[source[at+2]]
          } else {
            r += weight * source[at]
            g += weight * source[at+1]
            b += weight * source[at+2]
          }
        }
      }
      let factor = scale
      if (transfer) {
        const divisor = alpha ? coverage || 1 : sx * sy
        r = transfer.encode(r/divisor)
        g = transfer.encode(g/divisor)
        b = transfer.encode(b/divisor)
        factor = integer ? 1 : 1/65535
      }
      target[offset++] = r * factor + rounding
      target[offset++] = g * factor + rounding
      target[offset++] = b * factor + rounding
      target[offset++] = alpha ? coverage * scale + rounding : integer ? 65535 : 1
    }
  }
}
