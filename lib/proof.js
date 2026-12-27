import {outputProfile} from './output-profile.js'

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

function sampleType(bitDepth) {
  if (bitDepth===16) return Uint16Array
  if (bitDepth===8) return Uint8Array
  throw Error('Use 8-bit or 16-bit proof samples.')
}

export function proofGrid(bitDepth=8) {
  const Samples=sampleType(bitDepth)
  const rgb=new Samples(65**3*3)
  const max=2**bitDepth-1
  const knots=Array.from({length:65},(_,i)=>Math.round(i*max/64))
  let n=0
  for (const b of knots) for (const g of knots) for (const r of knots) {
    rgb[n++]=r
    rgb[n++]=g
    rgb[n++]=b
  }
  return rgb
}

export function proofInput(workingP3,delivery=false) {
  return workingP3&&!delivery?'display-p3':'srgb'
}

export async function buildProof(wasm,profile,options={},rgb) {
  const {intent=1,bpc=true,paper=false,monitor=false,inputSpace='srgb',
    bitDepth=rgb instanceof Uint16Array?16:8}=options
  validateProfile(profile,monitor)
  if (![0,1].includes(intent)) throw Error('Unknown rendering intent.')
  if (!['srgb','display-p3'].includes(inputSpace)) throw Error('Unknown proof input space.')
  const Samples=sampleType(bitDepth)
  rgb??=proofGrid(bitDepth)
  if (!(rgb instanceof Samples)||!rgb.length||rgb.length%3||rgb.length>3*1048576)
    throw Error('Invalid RGB proof samples.')
  const source=inputSpace==='display-p3'?await outputProfile(inputSpace):null
  const module=wasm instanceof WebAssembly.Module?wasm:await WebAssembly.compile(wasm)
  const wasi={}
  for (const {name} of WebAssembly.Module.imports(module)) wasi[name]=()=>8 // EBADF
  wasi.proc_exit=()=>{throw Error('The color conversion failed.')}
  const {exports:engine}=await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi})
  engine._initialize()
  const input=engine.malloc(rgb.byteLength)
  const icc=engine.malloc(profile.length)
  const from=source?engine.malloc(source.length):0
  const count=rgb.length/3
  const output=engine.malloc(count*4*Samples.BYTES_PER_ELEMENT)
  if (!icc||!input||!output||source&&!from) throw Error('Insufficient memory for this proof.')
  const memory=new Uint8Array(engine.memory.buffer)
  memory.set(profile,icc)
  if (source) memory.set(source,from)
  new Samples(engine.memory.buffer,input,rgb.length).set(rgb)
  const code=engine.proof(icc,profile.length,input,output,count,intent,bpc,paper,monitor,
    from,source?.length??0,bitDepth)
  if (code) throw Error('Little CMS could not simulate this output profile. Choose another file.')
  return new Samples(engine.memory.buffer,output,count*4).slice()
}
