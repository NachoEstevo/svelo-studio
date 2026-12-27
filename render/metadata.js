import { srgb } from '../assets/profiles/srgb.js'

// Read marker headers only. Blob slices keep the compressed image out of JS
// memory even when an encoder adds a large profile or other metadata.
function headerReader(blob) {
  let start = 0, bytes = new Uint8Array()
  return async offset => {
    if (offset < start || offset + 18 > start + bytes.length) {
      start = offset
      bytes = new Uint8Array(await blob.slice(offset, offset + 4096).arrayBuffer())
    }
    return bytes.subarray(offset - start, offset - start + 18)
  }
}

const text = bytes => String.fromCharCode(...bytes)
const u16 = n => Uint8Array.of(n >>> 8, n)

async function jpeg(blob, ppi) {
  const read = headerReader(blob)
  const signature = await read(0)
  if (signature[0] !== 255 || signature[1] !== 216) throw Error('Invalid JPEG signature.')
  let offset = 2, profileAt = 2, jfif = 0, tagged = false
  while (true) {
    const marker = await read(offset)
    if (marker[0] !== 255 || marker.length < 2) throw Error('Invalid JPEG marker.')
    const code = marker[1]
    if (code === 0xda || code === 0xd9) break  // SOS or EOI
    if (code === 255) { offset++; continue }   // marker fill
    const size = (marker[2] << 8) | marker[3]
    if (size < 2 || offset + size + 2 > blob.size) throw Error('Invalid JPEG segment.')
    if (code === 0xe0 && size >= 16 && text(marker.subarray(4,9)) === 'JFIF\0') jfif = offset
    if (code === 0xe2 && size > 16 && text(marker.subarray(4,16)) === 'ICC_PROFILE\0') tagged = true
    offset += size + 2
    if (code === 0xe0) profileAt = offset
  }
  if (tagged && !ppi) return blob

  let cursor = 2
  const parts = [blob.slice(0,2)]
  if (ppi) {
    const density = [Uint8Array.of(1), u16(ppi), u16(ppi)] // JFIF unit 1 is dots per inch.
    if (jfif) {
      parts.push(blob.slice(cursor,jfif+11), ...density)
      cursor = jfif + 16
    } else {
      parts.push(Uint8Array.of(255,224,0,16), 'JFIF\0', Uint8Array.of(1,2), ...density, Uint8Array.of(0,0))
    }
  }
  if (!tagged) {
    // Place the ICC segment after APP0, before the first scan.
    parts.push(blob.slice(cursor,profileAt), Uint8Array.of(255,226), u16(16+srgb.length),
      'ICC_PROFILE\0', Uint8Array.of(1,1), srgb)
    cursor = profileAt
  }
  parts.push(blob.slice(cursor))
  return new Blob(parts,{type:blob.type})
}

function pngChunk(name, data) {
  const bytes = new Uint8Array(data.length + 12)
  const fields = new DataView(bytes.buffer)
  fields.setUint32(0, data.length)
  bytes.set(new TextEncoder().encode(name),4)
  bytes.set(data,8)
  // PNG CRC-32 covers the four type bytes and payload, excluding the length.
  let crc = 0xffffffff
  for (const byte of bytes.subarray(4,-4)) {
    crc ^= byte
    for (let bit=0; bit<8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  fields.setUint32(bytes.length-4, ~crc)
  return bytes
}

async function png(blob, ppi) {
  const read = headerReader(blob)
  const first = await read(0)
  if (text(first.subarray(0,16)) !== '\x89PNG\r\n\x1a\n\0\0\0\rIHDR') throw Error('Invalid PNG signature.')
  let offset = 33, density = 0, tagged = false, gamma = false
  while (true) {
    const chunk = await read(offset)
    if (chunk.length < 12) throw Error('Incomplete PNG header.')
    const size = new DataView(chunk.buffer,chunk.byteOffset).getUint32(0)
    const name = text(chunk.subarray(4,8))
    if (offset + size + 12 > blob.size || name === 'IEND') throw Error('Invalid PNG header.')
    if (name === 'IDAT') break
    if (name === 'sRGB' || name === 'iCCP') tagged = true
    if (name === 'gAMA') gamma = true
    if (name === 'pHYs' && size === 9) density = offset
    offset += size + 12
  }
  if (tagged && !ppi) return blob
  const parts = [blob.slice(0,33)] // Immediately after IHDR and before any palette.
  if (!tagged) {
    parts.push(pngChunk('sRGB',Uint8Array.of(0)))
    if (!gamma) parts.push(pngChunk('gAMA',Uint8Array.of(0,0,177,143))) // sRGB fallback gamma 45455
  }
  if (ppi) {
    const physical = new Uint8Array(9)
    const fields = new DataView(physical.buffer)
    const perMeter = Math.max(1,Math.round(ppi / .0254))
    fields.setUint32(0,perMeter)
    fields.setUint32(4,perMeter)
    physical[8] = 1
    parts.push(pngChunk('pHYs',physical))
    if (density) parts.push(blob.slice(33,density))
  }
  parts.push(blob.slice(ppi && density ? density + 21 : 33))
  return new Blob(parts,{type:blob.type})
}

// For sRGB canvas exports only. Tagging does not convert pixel values or
// reinterpret an existing encoder-supplied ICC profile.
export async function tagOutput(blob, ppi=0) {
  if (!['image/jpeg','image/png'].includes(blob.type)) return blob
  if (!Number.isFinite(ppi) || ppi < 0 || ppi > 65535) throw RangeError('Invalid print resolution.')
  if (blob.type === 'image/png') return png(blob,ppi)
  return jpeg(blob,ppi ? Math.max(1,Math.round(ppi)) : 0)
}
