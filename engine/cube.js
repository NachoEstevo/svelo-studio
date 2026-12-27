// Iridas .cube data is RGB-interleaved, with red varying fastest.
export const cubes = new Map()
export const MAX_CUBE_BYTES = 32 * 1024 * 1024
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

function checkSpace(space) {
  if (space !== 'srgb' && space !== 'display-p3') {
    throw Error('Choose sRGB or Display P3 for the LUT color space.')
  }
  return space
}

function number(token) {
  const value = Math.fround(Number(token))
  if (!Number.isFinite(value) || !numeric.test(token)) {
    throw Error('This LUT contains an invalid number.')
  }
  return value
}

export function parseCube(text) {
  if (typeof text !== 'string' || text.length > MAX_CUBE_BYTES) {
    throw Error('Choose a text-based .cube file up to 32 MB.')
  }
  let size, data, min, max, space
  let offset = 0
  // Scan lines incrementally to avoid a second copy of a large file.
  const lines = /[^\r\n]+/g
  let match
  while ((match = lines.exec(text)) !== null) {
    // .cube has no standard field for primaries. Other readers can safely
    // ignore this comment. Never infer a color space from a title or path.
    const tag = /^\s*#\s*SVELO_COLOR_SPACE\b(.*)$/.exec(match[0])
    if (tag) {
      if (space || offset) throw Error('Declare the LUT color space only once, before the samples.')
      space = checkSpace(tag[1].trim())
      continue
    }
    const line = match[0].split('#', 1)[0].trim()
    if (!line) continue
    if (line.length > 4096) throw Error('A line in the LUT exceeds 4,096 characters.')
    const fields = line.split(/\s+/)
    const key = fields[0]
    if (key === 'TITLE' && !offset) continue
    if (key === 'LUT_3D_SIZE') {
      size = Number(fields[1])
      if (data || fields.length !== 2 || !/^\d+$/.test(fields[1]) || size < 2 || size > 65) {
        throw Error('The LUT must specify one 3D grid size from 2 to 65.')
      }
      data = new Float32Array(size ** 3 * 3)
      continue
    }
    if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      if (offset || fields.length !== 4 || (key === 'DOMAIN_MIN' ? min : max)) {
        throw Error('The LUT domain is invalid or appears more than once.')
      }
      const values = fields.slice(1).map(number)
      if (key === 'DOMAIN_MIN') min = values
      else max = values
      continue
    }
    if (key === 'LUT_3D_INPUT_RANGE') {
      if (offset || min || max || fields.length !== 3) throw Error('The LUT input range is invalid.')
      min = Array(3).fill(number(fields[1]))
      max = Array(3).fill(number(fields[2]))
      continue
    }
    if (!data || key.startsWith('LUT_')) throw Error('Choose a 3D LUT in .cube format.')
    if (fields.length !== 3) throw Error('Each LUT sample needs three RGB values.')
    if (offset >= data.length) throw Error('The LUT contains more samples than its grid size allows.')
    for (const field of fields) data[offset++] = number(field)
  }
  if (!data || offset !== data.length) throw Error('The 3D LUT is missing data.')
  min ??= [0, 0, 0]
  max ??= [1, 1, 1]
  for (let i = 0; i < 3; i++) {
    if (min[i] >= max[i] || !Number.isFinite(Math.fround(max[i] - min[i]))) {
      throw Error('Each LUT channel must have a finite range with its maximum above its minimum.')
    }
  }
  return {size, data, min, max, ...(space && {space})}
}

export function encodeCube(table, space) {
  if (!(table instanceof Float32Array) || table.length !== 33 ** 3 * 3 || !table.every(Number.isFinite)) {
    throw Error('Export requires a valid 33-point RGB LUT.')
  }
  const lines = ['TITLE "Svelo"', 'LUT_3D_SIZE 33', 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1']
  if (space !== undefined) lines.unshift('# SVELO_COLOR_SPACE ' + checkSpace(space))
  // Nine significant digits preserve all float32 values through text round trips.
  for (let i = 0; i < table.length; i += 3) {
    lines.push(`${table[i].toPrecision(9)} ${table[i+1].toPrecision(9)} ${table[i+2].toPrecision(9)}`)
  }
  return lines.join('\n') + '\n'
}
