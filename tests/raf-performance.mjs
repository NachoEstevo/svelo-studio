// Local diagnostic only. Never expose experiment-specific quality overrides in the editor.
import {readFile} from 'node:fs/promises'
import factory from '../assets/raw/wlibraw.js'
import {createBindings} from '../assets/raw/api.js'
import {WLibRawFile} from '../assets/raw/file.js'
import {OutputColor} from '../assets/raw/types.js'
import {sceneSettings,sceneParams,renderScene} from '../lib/raw-scene.js'
import {isXTransRaf} from '../lib/raf.js'

if (!process.argv[2]) throw Error('Run node tests/raf-performance.mjs path/to/file.RAF')
const input = await readFile(process.argv[2])
if (!isXTransRaf(input)) throw Error('Expected a Fujifilm RAF with a 6 × 6 X-Trans mosaic.')
const transfer = Uint16Array.from({length:65536}, (_,i)=>{
  const v = i/65535
  return Math.round(65535 * (v <= .0031308 ? v*12.92 : 1.055*v**(1/2.4)-.055))
})

async function measure(mode) {
  const start = performance.now()
  const module = await factory({noInitialRun:true})
  const file = WLibRawFile.open(module,createBindings(module),input)
  try {
    const scene = sceneSettings(file.metadata)
    const image = file.decode({
      outputBps:16, outputColor:OutputColor.Raw, linear:true, noAutoBright:true,
      halfSize:mode==='half', userQual:mode==='half' ? 3 : mode, ...sceneParams(scene),
    })
    try {
      const result = renderScene(image,{},scene,transfer)
      return {...result, mode, ms:Math.round(performance.now()-start)}
    } finally { image.free() }
  } finally { file.close() }
}

// Compare linear camera RGB before edits and sRGB codes after matrix application.
function compare(reference, image) {
  const {mode,width,height,ms,rgba,sceneProxy,scene} = image
  const stats = {mode,width,height,ms}
  if (reference.width === width && reference.height === height) {
    let sum = 0
    for (let i=0; i<rgba.length; i+=4) {
      for (let c=0; c<3; c++) sum += (rgba[i+c] - reference.rgba[i+c])**2
    }
    stats.nativePsnr = sum ? (10*Math.log10(65535**2*3*width*height/sum)).toFixed(2) : 'identical'
  }
  const a = reference.sceneProxy.raw16, b = sceneProxy.raw16
  if (reference.sceneProxy.width !== sceneProxy.width || a.length !== b.length) return stats
  const m = scene.matrix
  const code = (data,i,j) => {
    const x = data[i]*m[j] + data[i+1]*m[j+1] + data[i+2]*m[j+2]
    return Math.round(transfer[Math.max(0,Math.min(65535,Math.round(x)))] / 257)
  }
  const errors = new Uint32Array(256)
  let sum = 0
  for (let i=0; i<a.length; i+=4) {
    for (let j=0; j<9; j+=3) {
      const d = Math.abs(code(a,i,j)-code(b,i,j))
      sum += d
      errors[d]++
    }
  }
  const count = a.length*.75
  stats.fitMAE = (sum/count).toFixed(3)
  let cumulative = 0
  stats.fitP99 = errors.findIndex(n=>(cumulative+=n) >= count*.99)
  return stats
}

const reference = await measure(3)
const rows = [compare(reference,reference)]
for (const mode of [0,1,2,4,'half']) rows.push(compare(reference,await measure(mode)))
console.table(rows)
