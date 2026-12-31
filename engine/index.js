// Browser bridge for the Blood color engine in src/.
import { noiseSamples } from './noise.js'
import { mapWorkspace } from './hue-sat.js'
import { profileWorkspace } from './look.js'
import { cameraSolver } from './camera.js'
import { cubes } from './cube.js'

export const LUT_SIZE = 33
const LUT_FLOATS = LUT_SIZE ** 3 * 3
const CURVE_SAMPLES = 1025
const SCENE_SAMPLES = 4096
const unitMatrix = [1,0,0, 0,1,0, 0,0,1]
const BINS = 3 * 256
const SLIDERS = [
  'contrast', 'highlights', 'shadows', 'whites', 'blacks',
  'temperature', 'tint', 'vibrance', 'saturation', 'balance'
]
const identity = [[0, 0], [1, 1]]
const clamp = (x, min = -100, max = 100) =>
  Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : 0

function sortedPoints(points) {
  if (!Array.isArray(points) || points.length < 2) return identity
  const byX = new Map()
  for (const [x, y] of points) {
    // Deduplicate knots at wasm precision to keep segment widths positive.
    byX.set(Math.fround(clamp(x, 0, 1)), clamp(y, 0, 1))
  }
  return byX.size > 1 ? [...byX].sort(([a], [b]) => a - b) : identity
}

function parameters(settings) {
  const packed = [clamp(settings.exposure, -5, 5)]
  for (const key of SLIDERS) packed.push(clamp(settings[key]) / 100)
  for (let i = 0; i < 8; i++) {
    const [h, s, l] = settings.hsl?.[i] ?? []
    packed.push(clamp(h) / 100, clamp(s) / 100, clamp(l) / 100)
  }
  for (let i = 0; i < 3; i++) {
    const [h, s, l] = settings.grading?.[i] ?? []
    packed.push(clamp(h, 0, 360) / 60, clamp(s, 0, 100) / 100, clamp(l) / 100)
  }
  for (let i = 0; i < 3; i++) {
    const [hue, saturation] = settings.calibration?.[i] ?? []
    packed.push(clamp(hue) / 100, clamp(saturation) / 100)
  }
  for (let i = 0; i < 4; i++) {
    const points = sortedPoints(settings.curves?.[i])
    packed.push(points.length)
    for (const [x, y] of points) packed.push(x, y)
  }
  return packed
}

export async function createEngine(bytes) {
  if (!bytes) {
    const response = await fetch(new URL('./color.wasm', import.meta.url))
    if (!response.ok) throw new Error('Unable to load the color engine.')
    bytes = await response.arrayBuffer()
  }
  const { instance } = await WebAssembly.instantiate(bytes)
  const wasm = instance.exports
  wasm.__wasm_call_ctors?.()

  function allocate(size) {
    const ptr = wasm.blood_alloc(size, 16) >>> 0
    if (!ptr) throw new RangeError('The color engine ran out of memory.')
    return ptr
  }

  // Reuse the larger workspace across images. Refresh views after any growth.
  const out = allocate(LUT_FLOATS * 4)
  const grid = allocate(8 * 4)
  const camera = cameraSolver(wasm,allocate)
  const prepareMap = mapWorkspace(wasm,allocate)
  const profile = profileWorkspace(wasm,allocate,out,LUT_FLOATS*4)
  let capacity = 4096
  let input = allocate(capacity)
  function reserve(size) {
    if (size <= capacity) return
    const next = 2 ** Math.ceil(Math.log2(size))
    const ptr = allocate(next)
    wasm.blood_free(input, capacity)
    capacity = next
    input = ptr
  }

  function applyCube(cube, amount) {
    const length = cube.data.length + 6
    reserve(length * 4)
    const packed = new Float32Array(wasm.memory.buffer, input, length)
    packed.set(cube.min)
    packed.set(cube.max, 3)
    packed.set(cube.data, 6)
    wasm.apply_cube(input, length, cube.size, amount, out, LUT_FLOATS)
  }

  function buildLut(settings, adaptive) {
    const values = parameters(settings)
    reserve(values.length * 4)
    new Float32Array(wasm.memory.buffer, input, values.length).set(values)
    wasm.color_lut(input, values.length, out, LUT_FLOATS, adaptive ? grid : 0, adaptive ? 8 : 0)
    if (typeof settings.lutId === 'string') {
      const cube = cubes.get(settings.lutId)
      const amount = clamp(settings.lutAmount ?? 100, 0, 100)
      if (cube && amount > 0) applyCube(cube, amount / 100)
    }
    return new Float32Array(wasm.memory.buffer, out, LUT_FLOATS).slice()
  }

  // Keep exposure updates independent of curve sorting or 3D LUT generation.
  // The first five slots are also the entire input to the 1D tone table.
  function sceneControls(settings) {
    const s = new Float32Array(wasm.memory.buffer, input, 28)
    for (let i = 0; i < 5; i++) s[i] = clamp(settings[SLIDERS[i]]) / 100
    s[5] = clamp(settings.rolloff ?? 50, 0, 100) / 100
    return s
  }

  function sceneParameters(settings,scene) {
    const s = sceneControls(settings)
    const transform = camera.transform(scene,settings)
    s[27] = settings.profileExposure ? transform?.exposureOffset ?? 0 : 0
    s[6] = clamp(settings.exposure, -5, 5) + s[27]
    s[7] = clamp(settings.temperature) / 100
    s[8] = clamp(settings.tint) / 100
    for (let i = 0; i < 6; i++) s[9+i] = clamp(settings.calibration?.[i >> 1]?.[i & 1]) / 100
    const matrix = transform?.matrix ?? scene?.matrix ?? unitMatrix
    if (matrix.length !== 9) throw Error('The camera color matrix must have nine entries.')
    for (let i = 0; i < 9; i++) {
      const value = matrix[i]
      if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value))) {
        throw Error('Invalid camera color matrix.')
      }
      s[15+i] = value
    }
    return {transform,map:settings.hueSatMap ? transform?.map ?? null : null}
  }

  function noise(source,coarse) {
    const {limits,pack,length} = noiseSamples(source,coarse)
    reserve(12+length*2)
    new Float32Array(wasm.memory.buffer,input,3).set(limits)
    pack(new Uint16Array(wasm.memory.buffer,input+12,length))
    const measure = coarse ? wasm.raw_noise_scales : wasm.raw_noise
    measure(input+12,length,input,3,out,3)
    const [luma,chroma,confidence] = new Float32Array(wasm.memory.buffer,out,3)
    return {luma,chroma,confidence}
  }

  return {
    wireGuide(light,stride,radius,checkPair=false) {
      if(!wasm.wire_guide||!(light instanceof Float32Array)||light.length>96*65||
          !Number.isInteger(stride)||stride<17||stride>65)return
      const n=light.length
      reserve(20*n)
      new Float32Array(wasm.memory.buffer,input,n).set(light)
      const length=checkPair?8:4
      // Clear optional output when an older cached engine writes only the main arc.
      if(checkPair)new Float32Array(wasm.memory.buffer,out+16,4).fill(0)
      const ok=wasm.wire_guide(input,n,stride,radius,input+4*n,4*n,out,length)
      if(ok===1)return new Float32Array(wasm.memory.buffer,out,length).slice()
    },
    // Borrow the existing scratch block for one local RGBA crop, the
    // coverage image and the foreground/background distance fields.
    brushOutline(pixels,mask,width,radius) {
      const count=pixels.length/4,height=count/width
      if(!(pixels instanceof Uint8ClampedArray)||!(mask instanceof Uint8ClampedArray)||
          pixels.length!==mask.length||![width,height].every(n=>Number.isInteger(n)&&n>=5&&n<=512)||
          !Number.isFinite(radius)||radius<=0||radius>512)throw RangeError('Invalid brush region.')
      reserve(20*count)
      const bytes=new Uint8Array(wasm.memory.buffer,input,8*count)
      bytes.set(pixels)
      bytes.set(mask,4*count)
      const changed=wasm.brush_outline(input,4*count,input+4*count,4*count,width,radius,input+8*count,3*count)
      if(changed<0)throw Error('Could not follow the edge of this brush stroke.')
      if(changed)mask.set(bytes.subarray(4*count))
      return changed
    },
    cameraPlan: camera.solve,
    // The returned view borrows scratch memory until the next engine call.
    linearTile(pixels,stride,rect,tile,coordinates,matrix) {
      const {x,y,w,h}=rect
      const count=w*h*4, length=tile.w*tile.h*3
      if(!(pixels instanceof Uint16Array)||count>4194304||length>1048576||
        ![x,y,w,h,stride,tile.w,tile.h].every(Number.isInteger)||x<0||y<0||w<1||h<1||
        tile.w<1||tile.h<1||x+w>stride||(y+h)*stride*4>pixels.length||
        coordinates.length!==6||matrix.length!==9)throw RangeError('Invalid linear RAW tile.')
      reserve(80+count*2+length*4)
      const data=input+80, result=data+count*2
      const src=new Uint16Array(wasm.memory.buffer,data,count)
      for(let j=0;j<h;j++){
        const start=((y+j)*stride+x)*4
        src.set(pixels.subarray(start,start+4*w),j*4*w)
      }
      const args=new Float32Array(wasm.memory.buffer,input,19)
      args.set([w,h,tile.w,tile.h,...coordinates,...matrix])
      if(!wasm.linear_tile(data,count,input,args.length,result,length))throw Error('Invalid scene transform.')
      return new Float32Array(wasm.memory.buffer,result,length)
    },
    scenePlan(settings = {}, scene = {}) {
      const {map,transform} = sceneParameters(settings,scene)
      const length = map ? 58 : 40
      wasm.scene_plan(input, 24, out, length)
      const plan = new Float32Array(wasm.memory.buffer, out, length).slice()
      return {
        input: plan.subarray(0, 9), balanced: plan.subarray(9, 18),
        output: plan.subarray(18, 27), inverse: plan.subarray(27, 36),
        tone: plan.subarray(36, 40),
        map: map && {...map, toProPhoto:plan.subarray(40,49), fromProPhoto:plan.subarray(49,58)},
        profile: profile.plan(settings,transform),
      }
    },
    sceneSample(rgb, settings = {}, scene = {}) {
      if (rgb?.length !== 3 || !rgb.every(Number.isFinite)) throw Error('Expected a linear camera RGB sample.')
      const map = prepareMap(sceneParameters(settings,scene).map)
      wasm.scene_sample(input,24,map?.ptr??0,map?.length??0,...rgb,out,3)
      return new Float32Array(wasm.memory.buffer,out,3).slice()
    },
    // Accept an exposed linear P3 sample, after any spatial corrections.
    profileSample(rgb,settings = {},scene = {}) {
      if (rgb?.length !== 3 || !rgb.every(Number.isFinite)) throw Error('Expected a linear P3 sample.')
      return profile.sample(rgb,settings,camera.transform(scene,settings))
    },
    sceneTone(settings = {}) {
      sceneControls(settings)
      wasm.scene_tone(input, 5, out, SCENE_SAMPLES)
      return new Float32Array(wasm.memory.buffer, out, SCENE_SAMPLES).slice()
    },
    scenePeak(settings, peak) {
      sceneControls(settings)
      return wasm.scene_peak(input, 6, peak)
    },
    rawNoise: source => noise(source,false),
    rawNoiseScales: source => noise(source,true),
    sceneMeter({width,height,raw16,scene}, settings = {}) {
      const pixels = width * height
      if (!(raw16 instanceof Uint16Array) || !Number.isInteger(width) || !Number.isInteger(height)
          || width < 1 || height < 1 || raw16.length !== pixels*4) {
        throw Error('Expected a linear 16-bit camera preview.')
      }
      const count = Math.min(65536,pixels)
      reserve(28*4 + count*8)
      const map = prepareMap(sceneParameters(settings,scene).map,count)
      const s = new Float32Array(wasm.memory.buffer, input, 28)
      const limits = scene?.clipLevels
      s.set(limits?.length===3 && limits.every(x=>x>0 && x<=1) ? limits : [0,0,0],24)
      const offset = input + s.byteLength
      const sample = new Uint16Array(wasm.memory.buffer,offset,count*4)
      if (count === pixels) sample.set(raw16)
      else {
        // One position per equal-area stratum. Shift by the golden ratio
        // to avoid repeatedly sampling one phase of regular stripes.
        const step = pixels / count
        for (let i=0; i<count; i++) {
          const j = 4 * Math.floor((i + ((i*40503)&65535)/65536) * step)
          for (let c=0; c<3; c++) sample[i*4+c] = raw16[j+c]
        }
      }
      if (map) wasm.scene_map_meter(input,s.length,offset,sample.length,map.ptr,map.length,map.cache,count*6,map.reuse,out,4)
      else wasm.scene_meter(input,s.length,offset,sample.length,out,4)
      const [centistops,aboveWhite,clipped,peak] = new Float32Array(wasm.memory.buffer,out,4)
      return {exposure:centistops/100 || 0,aboveWhite,clipped:clipped<0?null:clipped,peak}
    },
    neutralBalance(sample) {
      if (!Array.isArray(sample) && !ArrayBuffer.isView(sample)) return null
      if (sample.length !== 3 && sample.length !== 4) return null
      if (sample.length === 4 && !(Number.isFinite(sample[3]) && sample[3] > 0 && sample[3] <= 255)) return null
      const [r, g, b] = sample
      if (![r, g, b].every(Number.isFinite)) return null
      if (!wasm.neutral_balance(r, g, b, out, 2)) return null
      const [temperature, tint] = new Int32Array(wasm.memory.buffer, out, 2)
      return {temperature, tint}
    },
    // Portable .cube tables always use the standard uniform lattice.
    lut(settings = {}) { return buildLut(settings, false) },
    renderLut(settings = {}) {
      const data = buildLut(settings, true)
      return {data, grid: new Float32Array(wasm.memory.buffer, grid, 8).slice()}
    },
    curve(points) {
      const values = sortedPoints(points).flat()
      reserve(values.length * 4)
      new Float32Array(wasm.memory.buffer, input, values.length).set(values)
      wasm.sample_curve(input, values.length, out, CURVE_SAMPLES)
      return new Float32Array(wasm.memory.buffer, out, CURVE_SAMPLES).slice()
    },
    histogram(rgba) {
      if (rgba.BYTES_PER_ELEMENT !== 1 || rgba.length % 4) {
        throw new TypeError('The histogram requires 8-bit RGBA pixels.')
      }
      reserve(rgba.length)
      new Uint8Array(wasm.memory.buffer, input, rgba.length).set(rgba)
      wasm.rgb_histogram(input, rgba.length, out, BINS)
      return new Uint32Array(wasm.memory.buffer, out, BINS).slice()
    },
  }
}
