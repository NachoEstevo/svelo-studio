// DNG 1.7.1, pp. 49–51 and 64. Retain the native saturation-fastest order.
// The renderer packs a grid into a bounded texture. At most 3 MiB per table.
const maxCells = 262144
function check(ok) {
  if (!ok) throw Error('Invalid or unsupported DCP HueSatMap.')
}

function cellCount(dims) {
  check(Array.isArray(dims) && dims.length === 3 && dims.every(Number.isInteger))
  const [h,s,v] = dims
  check(h >= 1 && h <= 1024 && s >= 2 && s <= 256 && v >= 1 && v <= 256 && h*s*v <= maxCells)
  return h*s*v
}

export function validateProfileMap({dims,encoding,tables}) {
  const count = cellCount(dims)
  check(encoding === 0 || encoding === 1 && dims[2] > 1)
  check(Array.isArray(tables) && (tables.length === 1 || tables.length === 2))
  for (const table of tables) {
    check(table instanceof Float32Array && table.length === count*3)
    for (let i=0; i<table.length; i+=3) {
      // Bound multipliers and angles before passing untrusted values to the GPU.
      check(Math.abs(table[i]) <= 360 && table[i+1] >= 0 && table[i+1] <= 32 && table[i+2] >= 0 && table[i+2] <= 32)
      if (i % (3*dims[1]) === 0) check(table[i+2] === 1)
    }
  }
}

function readTable({word,uint,float,payload},tag,dims) {
  const [h,s,v] = dims
  const count = uint(tag+4)
  const compact = count === h*(s-1)*v*3
  check(word(tag+2) === 11 && (compact || count === h*s*v*3))
  let offset = payload(tag,4*count)
  const table = new Float32Array(h*s*v*3)
  for (let base=0; base<table.length; base+=3*s) {
    for (let i=base+(compact?3:0); i<base+3*s; i++) {
      table[i] = float(offset)
      offset += 4
    }
    // Older Adobe SDK profiles may omit each zero-saturation triplet.
    // Extend the first measured hue/scale and fix the neutral value at unity.
    if (compact) {
      table[base] = table[base+3]
      table[base+1] = table[base+4]
      table[base+2] = 1
    }
  }
  return table
}

export function readProfileMap(tags) {
  const {entries,word,uint,payload} = tags
  const shape = entries.get(50937)
  const data = [entries.get(50938),entries.get(50939)].filter(Boolean)
  if (!shape && !data.length) return null
  check(shape && word(shape+2) === 4 && data.length)
  const n = uint(shape+4)
  check(n === 3 || n === 2)
  const p = payload(shape,n*4)
  const dims = [uint(p),uint(p+4),n === 2 ? 1 : uint(p+8)]
  cellCount(dims)
  const range = entries.get(52551)
  if (range) {
    // ProfileDynamicRange v1, standard dynamic range only.
    check(word(range+2) === 7 && uint(range+4) === 8)
    const at = payload(range,8)
    check(word(at) === 1 && word(at+2) === 0)
  }
  let encoding = 0
  const tag = entries.get(51107)
  if (tag && dims[2] > 1) {
    check(word(tag+2) === 4 && uint(tag+4) === 1)
    encoding = uint(tag+8)
    check(encoding === 0 || encoding === 1)
  }
  const map = {dims,encoding,tables:data.map(tag => readTable(tags,tag,dims))}
  validateProfileMap(map)
  return map
}
