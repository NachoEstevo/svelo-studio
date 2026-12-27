// The Little CMS module is loaded once per disposable proof worker.
// No WASI file access or network host functions are provided.
export const maxProfileSize = 32 * 1024 * 1024

export function validateProfile(bytes, monitor = false) {
  if (bytes.length > maxProfileSize) throw Error('Choose an ICC profile under 32 MB.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  function tag(i) { return String.fromCharCode(...bytes.subarray(i, i+4)) }
  if (bytes.length < 132 || tag(36) !== 'acsp' || view.getUint32(0) !== bytes.length) {
    throw Error('This file is incomplete or is not an ICC profile.')
  }
  if (monitor && (tag(12) !== 'mntr' || tag(16) !== 'RGB ')) {
    throw Error('Choose an RGB monitor profile for the display warning.')
  }
  if (!monitor && (tag(12) !== 'prtr' || !['RGB ', 'CMYK'].includes(tag(16)))) {
    throw Error('Choose an RGB or CMYK printer profile for the paper you plan to use.')
  }
  const entries = view.getUint32(128)
  const directory = 132 + entries * 12
  if (!entries || entries > 4096 || directory > bytes.length) throw Error('Invalid ICC tag directory.')
  for (let i = 132; i < directory; i += 12) {
    const offset = view.getUint32(i + 4)
    const size = view.getUint32(i + 8)
    if (offset < directory || offset + size > bytes.length) throw Error('This ICC profile is truncated.')
  }
  return tag(16).trim()
}

export function proofGrid() {
  const rgb = new Uint8Array(65 ** 3 * 3)
  const knots = Array.from({length:65}, (_, i) => Math.round(i * 255 / 64))
  let n = 0
  for (const b of knots) for (const g of knots) for (const r of knots) {
    rgb[n++] = r
    rgb[n++] = g
    rgb[n++] = b
  }
  return rgb
}

export async function buildProof(wasm, profile, {intent=1,bpc=true,paper=false,monitor=false}={}, rgb=proofGrid()) {
  validateProfile(profile,monitor)
  if (![0, 1].includes(intent)) throw Error('Unknown rendering intent.')
  const module = await WebAssembly.compile(wasm)
  const wasi = {}
  for (const {name} of WebAssembly.Module.imports(module)) wasi[name] = () => 8 // EBADF
  wasi.proc_exit = () => { throw Error('The color conversion failed.') }
  const {exports: engine} = await WebAssembly.instantiate(module, {wasi_snapshot_preview1:wasi})
  engine._initialize()
  const input = engine.malloc(rgb.length)
  const icc = engine.malloc(profile.length)
  const count = rgb.length / 3
  const output = engine.malloc(count * 4)
  if (!icc || !input || !output) throw Error('Insufficient memory for this proof.')
  const memory = new Uint8Array(engine.memory.buffer)
  memory.set(profile, icc)
  memory.set(rgb, input)
  const code = engine.proof(icc, profile.length, input, output, count, intent, bpc, paper, monitor)
  if (code) throw Error('Little CMS could not simulate this output profile. Choose another file.')
  return new Uint8Array(engine.memory.buffer, output, count * 4).slice()
}
