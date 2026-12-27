// Run with node engine/verify.mjs. Tests use the same wrapper and WASM as the browser.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createEngine, LUT_SIZE } from './index.js'
import { cubes, encodeCube, MAX_CUBE_BYTES, parseCube } from './cube.js'
import { auditControls } from './control-audit.mjs'
import { parseCameraProfile } from '../lib/camera-profile.js'
import { mapTags, profileFixture } from '../tests/profile-fixture.js'

const bytes = await readFile(process.argv[2] || new URL('./color.wasm', import.meta.url))
const engine = await createEngine(bytes)
const { lut, histogram } = engine
function rgb(table, r, g = r, b = r) {
  const i = 3 * ((b * LUT_SIZE + g) * LUT_SIZE + r)
  return [table[i], table[i + 1], table[i + 2]]
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`)
}

const identity = lut()
assert.equal(identity.length, 3 * 33 ** 3)
for (let i = 0; i < 33 ** 3; i++) {
  assert.equal(identity[3 * i], (i % 33) / 32)
  assert.equal(identity[3 * i + 1], (Math.floor(i / 33) % 33) / 32)
  assert.equal(identity[3 * i + 2], Math.floor(i / 1089) / 32)
}

// Stops are applied in linear light and encoded back into sRGB.
close(rgb(lut({exposure: 1}), 16)[0], 0.685836)
close(rgb(lut({exposure: -1}), 16)[0], 0.36078)
const warm = rgb(lut({temperature: 65}), 16)
assert.ok(warm[0] > warm[1] && warm[1] > warm[2])
const magenta = rgb(lut({tint: 55}), 16)
assert.ok(magenta[0] > magenta[1] && magenta[2] > magenta[1])
const mono = rgb(lut({saturation: -100}), 32, 0, 0)
for (const channel of mono) close(channel, 0.2126)

const { neutralBalance } = engine
for (const invalid of [
  null, {}, [12], [1, 2, 3, 4, 5], [NaN, 70, 90], [110, 80, Infinity], [120, '90', 70],
  [255, 175, 166], [252, 252, 252], [4, 2, 8], [0, 120, 100], [140, 130, 130, 0]
]) assert.equal(neutralBalance(invalid), null)
assert.deepEqual(neutralBalance(new Uint8Array([140, 140, 140, 255])), {temperature: 0, tint: 0})
assert.deepEqual(neutralBalance([40, 140, 240]), {temperature: 100, tint: 100})
assert.deepEqual(neutralBalance([240, 20, 40]), {temperature: -100, tint: -100})

// Cast an achromatic ramp via the real LUT. Verify the exact inverse, then
// quantize to 8-bit and check that corrected RGB agrees within one code value.
for (const [temperature, tint] of [[-100, -100], [100, 100], [70, -40], [-22, 55], [43, 21]]) {
  const cast = lut({temperature, tint})
  for (const level of [6, 12, 16, 20]) {
    const sample = rgb(cast, level).map(x => x * 255)
    assert.deepEqual(neutralBalance(sample), {temperature: -temperature, tint: -tint})
    const bytes = sample.map(Math.round)
    const correction = lut(neutralBalance(bytes))
    const balanced = bytes.map((value, channel) => {
      const p = 32 * value / 255
      const i = Math.floor(p)
      const a = rgb(correction, i)[channel]
      const b = rgb(correction, i + 1)[channel]
      return 255 * (a + (p - i) * (b - a))
    })
    assert.ok(Math.max(...balanced) - Math.min(...balanced) < 1, String(balanced))
  }
}

// All 32 combinations of tonal sliders at their limits, with and without exposure.
const keys = ['contrast', 'highlights', 'shadows', 'whites', 'blacks']
for (const exposure of [-2, 0, 2]) {
  for (let mask = 0; mask < 32; mask++) {
    const settings = {exposure}
    keys.forEach((key, i) => settings[key] = (mask & (1 << i)) ? 100 : -100)
    const table = lut(settings)
    for (let i = 1; i < 33; i++) {
      assert.ok(rgb(table, i)[0] >= rgb(table, i - 1)[0] - 1e-6, JSON.stringify(settings))
    }
  }
}

const curve = [[0, 0], [0.25, 0.15], [0.5, 0.5], [0.75, 0.84], [1, 1]]
const samples = engine.curve(curve)
assert.ok(samples instanceof Float32Array)
assert.equal(samples.length, 1025)
assert.ok(samples.every(x => x >= 0 && x <= 1))
assert.deepEqual(engine.curve([...curve].reverse()), samples)
assert.deepEqual(engine.curve([[0.5, 0], ...curve]), samples)
assert.ok(engine.curve([]).every((x, i) => Math.abs(x - i / 1024) < 1e-6))
const ramp = lut({curves: [curve]})
for (let i = 0; i < 33; i++) close(samples[i * 32], rgb(ramp, i)[0])
const red = lut({curves: [curve, [[1, 0.3], [0, 0.3]]]})
for (const [x, y] of curve) {
  const color = rgb(red, x * 32)
  close(color[0], 0.3)
  close(color[1], y)
  close(color[2], y)
}

const bands = [
  [32, 0, 0], [32, 16, 0], [32, 32, 0], [0, 32, 0],
  [0, 32, 32], [0, 0, 32], [16, 0, 32], [32, 0, 32]
]
bands.forEach((band, i) => {
  const hsl = []
  hsl[i] = [0, -100, 0]
  const table = lut({hsl})
  assert.deepEqual(rgb(table, ...band), [0.5, 0.5, 0.5])
  const other = bands[(i + 3) % bands.length]
  assert.deepEqual(rgb(table, ...other), rgb(identity, ...other))
})
const grading = [[240, 35, 8], [60, 20, -5], [0, 25, 3]]
const graded = lut({grading})
assert.ok(rgb(graded, 4)[2] > rgb(graded, 4)[0])
assert.ok(rgb(graded, 27)[2] < rgb(graded, 27)[0])

const full = {
  exposure: 0.45, contrast: 22, shadows: 42, highlights: -55, whites: 8, blacks: -15,
  temperature: -14, tint: 5, vibrance: 19, saturation: -8, grading, balance: 12,
  curves: [curve, curve, curve, curve], hsl: bands.map((_, i) => [i * 4, 9 - i, -8])
}
const calibration = [[24, 15], [-16, 10], [8, -9]]
const calibrated = {...full, calibration}
const previous = lut(full)
assert.ok(previous.every(x => x >= 0 && x <= 1))
assert.deepEqual(lut({...full, calibration: [[0, 0], [0, 0], [0, 0]]}), previous)
assert.deepEqual(lut({calibration: []}), identity)

// Every corner used to interpolate a neutral must match the uncalibrated
// lattice, even with all 64 combinations of extreme slider values.
for (let mask = 0; mask < 64; mask++) {
  const values = Array.from({length: 6}, (_, i) => (mask & (1 << i)) ? 100 : -100)
  const table = lut({calibration: [values.slice(0, 2), values.slice(2, 4), values.slice(4)]})
  assert.ok(table.every(x => x >= 0 && x <= 1))
  for (let i = 0; i < 32; i++) {
    for (let corner = 0; corner < 8; corner++) {
      const point = [i + (corner & 1), i + ((corner >> 1) & 1), i + (corner >> 2)]
      assert.deepEqual(rgb(table, ...point), rgb(identity, ...point))
    }
  }
}
const baked = lut(calibrated)
assert.deepEqual(parseCube(encodeCube(baked)).data, baked)
const rendered = engine.renderLut(calibrated)
assert.equal(rendered.grid.length, 8)
assert.ok(rendered.grid.every(x => x > 0))
assert.ok(rendered.data.every(x => x >= 0 && x <= 1))
assert.ok(rendered.data.some((x, i) => Math.abs(x - baked[i]) > 1 / 255))
assert.deepEqual(lut(calibrated), baked)
assert.deepEqual(engine.renderLut().data, identity)
assert.ok(engine.renderLut().grid.every(x => x === 0))
const mixer = {hsl: [[90, 80, 70], [-30, -40, 15], [], [], [], [40, 55, -15]]}
const mixed = lut(mixer)
for (let i = 0; i < 32; i++) {
  for (let corner = 0; corner < 8; corner++) {
    const point = [i + (corner & 1), i + ((corner >> 1) & 1), i + (corner >> 2)]
    assert.deepEqual(rgb(mixed, ...point), rgb(identity, ...point))
  }
}
const coloredGray = {curves: [[], [[0, 0], [0.5, 0.8], [1, 1]]]}
assert.notDeepEqual(rgb(lut({...coloredGray, ...mixer}), 16), rgb(lut(coloredGray), 16))

const exported = parseCube(encodeCube(previous))
assert.deepEqual(exported.data, previous)
assert.equal(exported.size, 33)
assert.throws(() => encodeCube(new Float32Array(9)))
const swap = '# swap red and blue\r\nTITLE "Swap"\r\nLUT_3D_SIZE 2\r\n' +
  '0 0 0\n0 0 1e0\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1 # white\n'
for (const invalid of [
  '', 'LUT_1D_SIZE 2', 'LUT_3D_SIZE 66', 'LUT_3D_SIZE 1', 'LUT_3D_SIZE 2.5',
  'LUT_3D_SIZE 2\n' + swap, 'DOMAIN_MIN 0 1 0\n' + swap,
  'DOMAIN_MAX 1 NaN 1\n' + swap, 'DOMAIN_MIN 0 0 0\nDOMAIN_MIN 0 0 0\n' + swap,
  swap.replace('1e0', '1e99'), swap.replace('1e0', 'NA'), swap.replace('1e0', ''),
  swap + '0 0 0', swap.slice(0, -15), ' '.repeat(MAX_CUBE_BYTES + 1)
]) assert.throws(() => parseCube(invalid))
const lutId = 'channel-swap'
cubes.set(lutId, parseCube(swap))
auditControls(lut, rgb, lutId)
assert.deepEqual(lut({lutId, lutAmount: 0}), identity)
assert.deepEqual(lut({lutId: 'missing'}), identity)
assert.deepEqual(rgb(lut({lutId}), 8, 16, 24), [0.75, 0.5, 0.25])
assert.deepEqual(rgb(lut({lutId, lutAmount: 25}), 8, 16, 24), [0.375, 0.5, 0.625])
const source = rgb(previous, 8, 16, 24)
const result = rgb(lut({...full, lutId}), 8, 16, 24)
result.forEach((v, i) => close(v, source[2 - i]))
cubes.set(lutId, parseCube('DOMAIN_MIN .25 0 -1\nDOMAIN_MAX .75 1 1\n' + swap))
assert.deepEqual(rgb(lut({lutId}), 4, 16, 24), [0.875, 0.5, 0])
assert.deepEqual(rgb(lut({lutId}), 28, 16, 24), [0.875, 0.5, 1])
cubes.set(lutId, parseCube(swap.replace('1 1 1 #', '2 -1 1 #')))
assert.deepEqual(rgb(lut({lutId}), 32), [1, 0, 1])
assert.deepEqual(rgb(lut({lutId}), 16), [0.625, 0.25, 0.5])
cubes.set(lutId, exported)
assert.deepEqual(lut({lutId}), previous)

const bins = histogram(new Uint8ClampedArray([255, 11, 30, 255, 99, 11, 1, 128, 255, 0, 0, 0]))
assert.equal(bins.length, 768)
assert.equal(bins[255], 1)
assert.equal(bins[99], 1)
assert.equal(bins[256 + 11], 2)
assert.equal(bins[512 + 30], 1)
assert.equal(bins[512 + 1], 1)
assert.equal(bins.reduce((a, b) => a+b, 0), 6)
assert.throws(() => histogram(new Uint8Array(3)))
assert.ok(histogram(new Uint8Array(0)).every(x => x === 0))
const pixels = new Uint8Array(512 * 512 * 4).fill(255)
assert.equal(histogram(pixels)[255], 512 ** 2)
assert.deepEqual(previous, lut(full))
assert.deepEqual(lut(), identity)
console.log(`OK. ${bytes.length} bytes, ${33**3} LUT samples, 96 tonal ramps, white balance, curves, HSL, grading, .cube, RGB histogram.`)

function benchmark(name, run) {
  for (let i = 0; i < 10; i++) run()
  const times = []
  for (let i = 0; i < 100; i++) {
    const start = performance.now()
    run()
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  console.log(`${name} — median ${times[49].toFixed(2)} ms, p95 ${times[94].toFixed(2)} ms`)
}
benchmark('Exposure LUT', () => lut({ exposure: 0.4 }))
benchmark('Full LUT', () => lut(full))
benchmark('Full LUT + calibration', () => lut(calibrated))
benchmark('Full LUT + calibration + imported .cube', () => lut({...calibrated, lutId}))
benchmark('Image LUT + calibration + imported .cube', () => engine.renderLut({...calibrated, lutId}))
benchmark('512 × 512 histogram', () => histogram(pixels))
// Group sub-microsecond matrix updates to avoid reporting a rounded zero.
benchmark('1,000 RAW exposure plans', () => {
  const settings = {...calibrated}
  for (let i=0; i<1000; i++) {
    settings.exposure = i / 100 - 5
    engine.scenePlan(settings)
  }
})
benchmark('RAW gain table, all five tone controls', () => engine.sceneTone(full))
const meterImage = {width:2560,height:1708,raw16:new Uint16Array(2560*1708*4),scene:{clipLevels:[.8,.4,1]}}
for(let i=0;i<meterImage.raw16.length;i++) meterImage.raw16[i]=(i*193)%65536
benchmark('RAW metering, 65,536 samples from a 2560 px proxy', () => engine.sceneMeter(meterImage,calibrated))

// Generated dual-light DCPs. A white point change requires fresh lookups,
// while a moving exposure slider can reuse each sample's profile correction.
for (const dims of [[90,30,1],[36,16,16]]) {
  const tags = mapTags({dims, encoding:1, tables:[
    (h,s,v) => [h/12 - 4 + v/10, 1 + s/200, 1 + s*.002],
    (h,s,v) => [3 - h/24 - v/10, 1 - s/100, 1 - s*.003],
  ]})
  const embeddedProfile = parseCameraProfile(profileFixture(tags))
  const scene = {...meterImage.scene, embeddedProfile, model:embeddedProfile.model,
    cameraMatrix:[1,0,0,0,1,0,0,0,1], whiteBalanceSource:'camera', whiteBalance:[1,1,1], headroom:1}
  const image = {...meterImage,scene}
  const settings = {...calibrated, cameraProfile:'embedded', hueSatMap:true, kelvin:4100}
  const label = 'RAW meter, ' + dims.join('×') + ' HueSatMap'
  benchmark(label + ', changing white point', () => {
    settings.kelvin += 5
    engine.sceneMeter(image,settings)
  })
  benchmark(label + ', changing exposure', () => {
    settings.exposure += .01
    engine.sceneMeter(image,settings)
  })
}
