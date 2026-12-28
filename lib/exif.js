// Read only the leading metadata. Ignore unsupported containers and truncated tags.
export function exifBlock(bytes) {
  const u32 = (i, le = false) => bytes.getUint32(i, le)
  if (u32(0) === 0x49492a00 || u32(0) === 0x4d4d002a) return [0,bytes.byteLength]
  if (bytes.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 10 <= bytes.byteLength && bytes.getUint8(i) === 0xff;) {
      const marker = bytes.getUint8(i + 1)
      const size = bytes.getUint16(i + 2)
      if (marker === 0xda || marker === 0xd9 || size < 2) break
      if (marker === 0xe1 && u32(i + 4) === 0x45786966) return [i + 10, size - 8]
      i += 2 + size
    }
  } else if (u32(0) === 0x89504e47) {
    for (let i = 8; i + 8 <= bytes.byteLength; i += 12 + u32(i)) {
      if (u32(i + 4) === 0x65584966) return [i + 8, u32(i)] // PNG eXIf
    }
  } else if (u32(0) === 0x52494646 && u32(8) === 0x57454250) {
    for (let i = 12; i + 8 <= bytes.byteLength;) {
      const size = u32(i + 4, true)
      if (u32(i) === 0x45584946) { // WebP EXIF
        const skip = u32(i + 8) === 0x45786966 ? 6 : 0
        return [i + 8 + skip, size - skip]
      }
      i += 8 + size + size % 2
    }
  }
}

function tiffTags(view) {
  const le = view.getUint16(0) === 0x4949
  const u16 = i => view.getUint16(i, le)
  const u32 = i => view.getUint32(i, le)
  const tags = new Map()
  if (u16(2) !== 42) return tags

  function directory(start) {
    if (!start || start + 2 > view.byteLength) return
    const count = u16(start)
    for (let n = 0; n < count; n++) {
      const pos = start + 2 + 12 * n
      if (pos + 12 > view.byteLength) break
      const tag = u16(pos)
      const type = u16(pos + 2)
      const length = u32(pos + 4)
      const value = u32(pos + 8)
      if (type === 2 && length > 0 && length <= 256) {
        const offset = length > 4 ? value : pos + 8
        if (offset + length > view.byteLength) continue
        const data = new Uint8Array(view.buffer, view.byteOffset + offset, length)
        tags.set(tag, new TextDecoder().decode(data).split('\0')[0].trim())
      } else if (type === 3 && length === 1) tags.set(tag, u16(pos + 8))
      else if (type === 4 && length === 1) tags.set(tag, value)
      else if (type === 5 && length === 1 && value + 8 <= view.byteLength && u32(value + 4)) {
        tags.set(tag, u32(value) / u32(value + 4))
      }
    }
  }

  directory(u32(4))
  const exif = tags.get(0x8769)
  if (typeof exif === 'number') directory(exif)
  return tags
}

function shutterLabel(seconds) {
  if (!seconds) return ''
  const speed = 1 / seconds
  if (seconds < 1 && Math.abs(speed - Math.round(speed)) < 0.01) return '1/' + Math.round(speed) + ' s'
  return Number(seconds.toPrecision(4)) + ' s'
}

export async function readExif(source) {
  const empty = { iso: '', aperture: '', shutter: '', lens: '', model: '', author: '' }
  try {
    const limit = 256 * 1024
    // During import the storage layer already has the original bytes.
    const buffer = source instanceof ArrayBuffer ? source : await source.slice(0, limit).arrayBuffer()
    const range = exifBlock(new DataView(buffer, 0, Math.min(limit, buffer.byteLength)))
    if (!range || range[0] + range[1] > limit) return empty
    const tags = tiffTags(new DataView(buffer, ...range))
    const text = key => typeof tags.get(key) === 'string' ? tags.get(key) : ''
    const number = key => typeof tags.get(key) === 'number' ? tags.get(key) : 0
    const make = text(0x010f).replace(/ CORPORATION$/i, '')
    const model = text(0x0110)
    return {
      iso: number(0x8827) ? 'ISO ' + number(0x8827) : '',
      aperture: number(0x829d) ? 'f/' + Number(number(0x829d).toFixed(2)) : '',
      shutter: shutterLabel(number(0x829a)),
      lens: number(0x920a) ? Number(number(0x920a).toFixed(1)) + ' mm' : '',
      model: model.toLowerCase().startsWith(make.toLowerCase()) ? model : (make + ' ' + model).trim(),
      author: text(0x013b),
    }
  } catch {
    return empty
  }
}
