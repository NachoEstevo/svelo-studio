// Iridas .cube data is RGB-interleaved, with red varying fastest.
export const cubes = new Map()
export const MAX_CUBE_BYTES = 32 * 1024 * 1024
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

function number(token) {
  const value = Math.fround(Number(token))
  if (!Number.isFinite(value) || !numeric.test(token)) {
    throw Error('La LUT contiene un valor numérico inválido.')
  }
  return value
}

export function parseCube(text) {
  if (typeof text !== 'string' || text.length > MAX_CUBE_BYTES) {
    throw Error('El archivo .cube debe ser texto de hasta 32 MB.')
  }
  let size, data, min, max
  let offset = 0
  // Scan lines incrementally to avoid a second copy of a large file.
  const lines = /[^\r\n]+/g
  let match
  while ((match = lines.exec(text)) !== null) {
    const line = match[0].split('#', 1)[0].trim()
    if (!line) continue
    if (line.length > 4096) throw Error('Hay una línea demasiado larga en la LUT.')
    const fields = line.split(/\s+/)
    const key = fields[0]
    if (key === 'TITLE' && !offset) continue
    if (key === 'LUT_3D_SIZE') {
      size = Number(fields[1])
      if (data || fields.length !== 2 || !/^\d+$/.test(fields[1]) || size < 2 || size > 65) {
        throw Error('La LUT debe declarar un único tamaño 3D de 2 a 65.')
      }
      data = new Float32Array(size ** 3 * 3)
      continue
    }
    if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      if (offset || fields.length !== 4 || (key === 'DOMAIN_MIN' ? min : max)) {
        throw Error('El dominio de la LUT es inválido o está repetido.')
      }
      const values = fields.slice(1).map(number)
      if (key === 'DOMAIN_MIN') min = values
      else max = values
      continue
    }
    if (key === 'LUT_3D_INPUT_RANGE') {
      if (offset || min || max || fields.length !== 3) throw Error('Rango de entrada inválido.')
      min = Array(3).fill(number(fields[1]))
      max = Array(3).fill(number(fields[2]))
      continue
    }
    if (!data || key.startsWith('LUT_')) throw Error('Se necesita una LUT 3D en formato .cube.')
    if (fields.length !== 3) throw Error('Cada muestra de la LUT debe tener tres canales RGB.')
    if (offset >= data.length) throw Error('La LUT tiene más muestras que las declaradas.')
    for (const field of fields) data[offset++] = number(field)
  }
  if (!data || offset !== data.length) throw Error('Faltan datos en la LUT 3D.')
  min ??= [0, 0, 0]
  max ??= [1, 1, 1]
  for (let i = 0; i < 3; i++) {
    if (min[i] >= max[i] || !Number.isFinite(Math.fround(max[i] - min[i]))) {
      throw Error('El máximo de cada canal debe superar al mínimo en el dominio de la LUT.')
    }
  }
  return {size, data, min, max}
}

export function encodeCube(table) {
  if (!(table instanceof Float32Array) || table.length !== 33 ** 3 * 3 || !table.every(Number.isFinite)) {
    throw Error('Se necesita una LUT RGB válida de tamaño 33.')
  }
  const lines = ['TITLE "Luma"', 'LUT_3D_SIZE 33', 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1']
  // Nine significant digits preserve all float32 values through text round trips.
  for (let i = 0; i < table.length; i += 3) {
    lines.push(`${table[i].toPrecision(9)} ${table[i+1].toPrecision(9)} ${table[i+2].toPrecision(9)}`)
  }
  return lines.join('\n') + '\n'
}
