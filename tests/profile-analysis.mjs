// Local, read-only survey of one DCP profile IFD per regular .dcp file.
// Reads directory entries, unsigned scalar tags, grid dimensions and the
// dynamic-range flag only. No matrix, curve, table, model or name payloads.
import { closeSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2] ?? '/Library/Application Support/Adobe/CameraRaw/CameraProfiles'

function* files(path, group) {
  for (const entry of readdirSync(path, {withFileTypes: true})) {
    const file = join(path, entry.name)
    if (entry.isDirectory()) yield* files(file, group ?? entry.name)
    if (entry.isFile() && /\.dcp$/i.test(entry.name)) yield [file, group]
  }
}

function readProfile(fd) {
  const length = fstatSync(fd).size
  function read(offset, size) {
    if (offset + size > length) throw Error('Truncated profile')
    const bytes = Buffer.alloc(size)
    if (readSync(fd, bytes, 0, size, offset) !== size) throw Error('Incomplete IFD read')
    return new DataView(bytes.buffer, bytes.byteOffset, size)
  }
  const header = read(0, 8)
  const order = header.getUint16(0)
  const le = order === 0x4949
  if ((!le && order !== 0x4d4d) || header.getUint16(2, le) !== 0x4352) throw Error('Unknown header')
  const offset = header.getUint32(4, le)
  const count = read(offset, 2).getUint16(0, le)
  if (count > 512) throw Error('Oversized IFD')
  const directory = read(offset + 2, count * 12)
  const tags = new Map()
  for (let i = 0; i < directory.byteLength; i += 12) {
    const id = directory.getUint16(i, le)
    const type = directory.getUint16(i + 2, le)
    const n = directory.getUint32(i + 4, le)
    const ptr = directory.getUint32(i + 8, le)
    if (tags.has(id)) throw Error('Repeated tag')
    const width = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][type]
    if (width && n * width > 4 && ptr + n * width > length) throw Error('Truncated tag')
    const tag = {type, n}
    if (n === 1 && type === 3) tag.value = directory.getUint16(i + 8, le)
    if (n === 1 && type === 4) tag.value = ptr
    if (id === 52551 && type === 7 && n === 8) tag.value = read(ptr + 2, 2).getUint16(0, le)
    if ([50937, 50981].includes(id) && type === 4 && n === 3) {
      const shape = read(ptr, 12)
      tag.dims = [0, 4, 8].map(p => shape.getUint32(p, le))
    }
    tags.set(id, tag)
  }
  return {le, tags}
}

function summarize({le, tags}) {
  const value = id => tags.get(id)?.value ?? 'absent'
  const count = id => tags.get(id)?.n ?? 0
  const matrix = ids => ids.filter(id => tags.has(id))
    .map(id => tags.get(id).type === 10 ? count(id) : 'unexpected type').join('/') || 'absent'
  function grid(id, samples) {
    const dims = tags.get(id)?.dims
    const present = samples.filter(key => tags.has(key))
    if (!dims && !present.length) return 'absent'
    if (!dims || !present.length) return 'incomplete'
    const n = dims[0] * dims[1] * dims[2] * 3
    if (present.some(key => count(key) !== n || tags.get(key).type !== 11)) return 'count/type mismatch'
    return dims.join('×') + ' (' + present.length + ')'
  }
  const curve = tags.get(50940)
  const data = {
    byteOrder: le ? 'II' : 'MM',
    illuminants: [50778, 50779, 52529].map(value).join('/'),
    colorMatrixElements: matrix([50721, 50722, 52531]),
    forwardMatrixElements: matrix([50964, 50965, 52532]),
    hueSatGrid: grid(50937, [50938, 50939, 52537]),
    lookGrid: grid(50981, [50982]),
    hueSatEncoding: value(51107),
    lookEncoding: value(51108),
    dynamicRange: value(52551),
    embedPolicy: value(50941),
    defaultBlackRender: value(51110),
    tonePoints: curve ? (curve.type === 11 && !(curve.n % 2) ? curve.n / 2 : 'invalid') : 'absent',
    profilePath: [50937, 50981, 50940].map(id => tags.has(id) ? 'yes' : 'no').join('/'),
    baselineExposureOffsetType: tags.get(51109)?.type ?? 'absent',
    calibrationSignature: tags.has(50932),
    gainTableMap2: tags.has(52544),
    groupName: tags.has(52552),
  }
  data.lookGridAndEncoding = data.lookGrid + ' / ' + data.lookEncoding
  return data
}

const totals = {}
for (const [file, folder] of files(root)) {
  const group = ['Adobe Standard', 'Camera'].includes(folder) ? folder : 'Other'
  const fd = openSync(file, 'r')
  try {
    const data = summarize(readProfile(fd))
    for (const key of ['All', group]) {
      const stats = totals[key] ??= {profiles: 0}
      stats.profiles++
      for (const [name, value] of Object.entries(data)) {
        const counts = stats[name] ??= {}
        counts[value] = (counts[value] ?? 0) + 1
      }
    }
  } finally {
    closeSync(fd)
  }
}
if (!totals.All) throw Error('No .dcp files found')
for (const stats of Object.values(totals)) {
  const points = Object.entries(stats.tonePoints)
    .filter(([value]) => Number.isInteger(Number(value)))
    .flatMap(([value, frequency]) => Array(frequency).fill(Number(value)))
    .sort((a, b) => a - b)
  const n = points.length
  if (n) stats.toneSummary = {
    profiles: n, min: points[0], max: points[n - 1],
    median: (points[Math.floor((n - 1) / 2)] + points[Math.floor(n / 2)]) / 2,
  }
}
console.log(JSON.stringify(totals, null, 2))
