import {compressedP3} from '../assets/profiles/p3.js'
import {crc32} from './crc32.js'

export function pngChunk(name, data) {
  const bytes = new Uint8Array(data.length + 12)
  const fields = new DataView(bytes.buffer)
  fields.setUint32(0, data.length)
  bytes.set(new TextEncoder().encode(name), 4)
  bytes.set(data, 8)
  fields.setUint32(bytes.length - 4, crc32(bytes.subarray(4,-4)))
  return bytes
}

function header(width, height, colorSpace) {
  const data = new Uint8Array(13)
  const view = new DataView(data.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  data[8] = 16
  data[9] = 6 // truecolor with unassociated alpha
  const parts = [Uint8Array.of(137,80,78,71,13,10,26,10), pngChunk('IHDR', data)]
  // The renderer has already converted the samples to the requested primaries.
  if (colorSpace === 'display-p3') {
    const name = new TextEncoder().encode('Display P3')
    const profile = new Uint8Array(name.length + 2 + compressedP3.length)
    profile.set(name)
    // The zero bytes after the name are its terminator and compression method.
    profile.set(compressedP3, name.length + 2)
    parts.push(pngChunk('iCCP', profile))
  } else {
    parts.push(pngChunk('sRGB', Uint8Array.of(0)), pngChunk('gAMA', Uint8Array.of(0,0,177,143)))
  }
  return parts
}

// Tiles arrive left to right and then top to bottom. Store just one horizontal
// band at a time and stream its scanlines to the browser's zlib implementation.
export function createPng16(width, height, colorSpace = 'srgb') {
  if (!['srgb','display-p3'].includes(colorSpace)) throw RangeError('Unsupported PNG color space.')
  if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= 0x7fffffff)) {
    throw RangeError('Invalid PNG dimensions.')
  }
  if (typeof CompressionStream === 'undefined') throw Error('This browser cannot encode 16-bit PNG files.')
  const compressor = new CompressionStream('deflate')
  const writer = compressor.writable.getWriter()
  const parts = header(width, height, colorSpace)
  const stride = width * 8 + 1
  let nextX = 0, nextY = 0, band, done = false, failed
  const drained = compressor.readable.pipeTo(new WritableStream({
    write(bytes) { if (bytes.length) parts.push(pngChunk('IDAT', bytes)) },
  })).catch(error => { failed = error })

  async function write({x,y,w,h}, pixels) {
    if (done || x !== nextX || y !== nextY || !Number.isInteger(w) || !Number.isInteger(h) ||
        w < 1 || h < 1 || x+w > width || y+h > height || band && band.length !== h * stride) {
      throw Error('PNG tiles must cover complete rows in order.')
    }
    const floating = pixels instanceof Float32Array
    if ((!floating && !(pixels instanceof Uint16Array)) || pixels.length !== w*h*4) {
      throw Error('Expected a full RGBA16 or RGBA float tile.')
    }
    if (!band) band = new Uint8Array(stride * h)
    let i = 0
    for (let row = 0; row < h; row++) {
      let pos = row * stride + 1 + x * 8
      const end = pos + w * 8
      while (pos < end) {
        if (floating && !Number.isFinite(pixels[i])) throw Error('Invalid floating-point sample.')
        const sample = floating ? Math.round(Math.max(0,Math.min(1,pixels[i])) * 65535) : pixels[i]
        i++
        band[pos++] = sample >>> 8
        band[pos++] = sample & 255
      }
    }
    nextX += w
    if (nextX !== width) return

    // PNG Sub filter is bytewise. Walk backwards to keep left neighbors intact,
    // including neighbors across a GPU tile boundary.
    for (let row = 0; row < h; row++) {
      const start = row * stride
      band[start] = 1
      for (let j = start + stride - 1; j >= start + 9; j--) band[j] -= band[j-8]
    }
    nextX = 0
    nextY += h
    const full = band
    band = null
    await writer.write(full)
  }

  async function finish() {
    if (done || nextX || nextY !== height) throw Error('Incomplete or closed PNG export.')
    done = true
    await writer.close()
    await drained
    if (failed) throw failed
    parts.push(pngChunk('IEND', new Uint8Array()))
    return new Blob(parts, {type:'image/png'})
  }

  function abort() {
    if (done) return
    done = true
    band = null
    parts.length = 0
    writer.abort().catch(() => {})
  }
  return {write, finish, abort}
}
