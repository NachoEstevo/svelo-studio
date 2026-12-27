// Offline CPU model of Luma's sRGB -> RGB16F 3D lookup -> RGBA8 path.
// Reference sources and interpretation are in ../docs/color-accuracy.md.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createEngine, LUT_SIZE } from '../engine/index.js'
import { cubes, parseCube } from '../engine/cube.js'

const decode = x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
const encode = y => y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055
const linear = Array.from({length: 256}, (_, code) => decode(code / 255))
const f = t => t > (6 / 29) ** 3 ? Math.cbrt(t) : t * 841 / 108 + 4 / 29

// Both samples use the same D65 white. No adaptation to a print white.
function lab(red, green, blue) {
  const r = linear[red], g = linear[green], b = linear[blue]
  const x = f((0.4123907992659595 * r + 0.3575843393838780 * g + 0.1804807884018343 * b) / (0.3127 / 0.3290))
  const y = f(0.2126390058715104 * r + 0.7151686787677559 * g + 0.0721923153607337 * b)
  const z = f((0.0193308187155919 * r + 0.119194779794626 * g + 0.9505321522496606 * b) / (0.3583 / 0.3290))
  return [116 * y - 16, red === green && green === blue ? 0 : 500 * (x - y), red === green && green === blue ? 0 : 200 * (y - z)]
}

// CIEDE2000, all three parametric weighting factors set to 1.
const rad = Math.PI / 180
const length = (x, y) => Math.sqrt(x * x + y * y)
function chromaWeight(c) {
  const ratio = (c / 25) ** 7
  return Math.sqrt(ratio / (1 + ratio))
}
function hue(a, b) {
  const h = Math.atan2(b, a) / rad
  return h < 0 ? h + 360 : h
}
function deltaE([l1, a1, b1], [l2, a2, b2]) {
  const scale = 1.5 - 0.5 * chromaWeight((length(a1, b1) + length(a2, b2)) / 2)
  const c1 = length(scale * a1, b1), c2 = length(scale * a2, b2)
  const h1 = hue(scale * a1, b1), h2 = hue(scale * a2, b2)
  let dh = h2 - h1, h = (h1 + h2) / 2
  if (c1 * c2 === 0) {
    dh = 0
    h = h1 + h2
  } else if (Math.abs(dh) > 180 + 1e-12) {
    dh -= Math.sign(dh) * 360
    h += h < 180 ? 180 : -180
  }
  const c = (c1 + c2) / 2
  const light = ((l1 + l2) / 2 - 50) ** 2
  const t = 1 - 0.17 * Math.cos(rad * (h - 30)) + 0.24 * Math.cos(rad * 2 * h)
    + 0.32 * Math.cos(rad * (3 * h + 6)) - 0.20 * Math.cos(rad * (4 * h - 63))
  const dl = (l2 - l1) / (1 + 0.015 * light / Math.sqrt(20 + light))
  const dc = (c2 - c1) / (1 + 0.045 * c)
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh * rad / 2) / (1 + 0.015 * c * t)
  const rotation = -2 * chromaWeight(c) * Math.sin(60 * rad * Math.exp(-(((h - 275) / 25) ** 2)))
  return Math.sqrt(dl * dl + dc * dc + dH * dH + rotation * dc * dH)
}

// Published checks 1, 7 and 11 from Sharma, Wu & Dalal, doi:10.1002/col.20070.
// --vectors reads the complete 34-pair reference text on stdin and exits.
const vectorsOnly = process.argv.includes('--vectors')
const vectors = vectorsOnly
  ? readFileSync(0, 'utf8').trim().split(/\r?\n/).map(line => line.trim().split(/\s+/).map(Number))
  : [[50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425],
     [50, 0, 0, 50, -1, 2, 2.3669],
     [50, 2.49, -0.001, 50, -2.49, 0.0011, 7.2195]]
assert.equal(vectors.length, vectorsOnly ? 34 : 3)
for (const row of vectors) {
  const a = row.slice(0, 3), b = row.slice(3, 6)
  assert.ok(Math.abs(deltaE(a, b) - row[6]) <= 0.00005, String(row))
  assert.ok(Math.abs(deltaE(b, a) - row[6]) <= 0.00005, String(row))
}
console.log(`CIEDE2000 verified against ${vectors.length} reference pairs in both directions.`)
if (vectorsOnly) process.exit(0)

const engine = await createEngine(readFileSync(new URL('../engine/color.wasm', import.meta.url)))
const last = LUT_SIZE - 1
const useFloat32 = process.argv.includes('--float32')
const uniform = process.argv.includes('--uniform')
const offset = (r, g, b) => 3 * (r + LUT_SIZE * (g + LUT_SIZE * b))
const quantize = y => Math.round(255 * Math.min(1, Math.max(0, y)))
function texture(settings) {
  const {data, grid} = uniform ? {data: engine.lut(settings)} : engine.renderLut(settings)
  const table = useFloat32 ? data : data.map(Math.f16round)
  const positions = linear.map((_, i) => {
    const x = i / 255
    if (!grid?.[0]) return x * last
    const [a, b, c, , s, t, u, v] = grid
    const pos = s * Math.min(x, a) + t * Math.max(0, Math.min(x, b) - a)
      + u * Math.max(0, Math.min(x, c) - b) + v * Math.max(0, x - c)
    return Math.min(last, pos)
  })
  table.positions = positions
  return table
}
function axis(table, code) {
  const p = table.positions[code]
  const i = Math.min(last - 1, Math.floor(p))
  return [i, p - i]
}
const lerp = (a, b, w) => a + (b - a) * w
function trilinear(table, r, g, b) {
  const [x, wx] = axis(table, r), [y, wy] = axis(table, g), [z, wz] = axis(table, b)
  const row = (i, j, c) => lerp(table[offset(x, i, j) + c], table[offset(x + 1, i, j) + c], wx)
  const plane = (j, c) => lerp(row(y, j, c), row(y + 1, j, c), wy)
  return [0, 1, 2].map(c => quantize(lerp(plane(z, c), plane(z + 1, c), wz)))
}

function neutrals() {
  cubes.set('permutation', parseCube('LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1'))
  const settings = {
    identity: {},
    hsl: {hsl: [[70, 80, 50], [-40, 60, -20], [5, 25, 0], [35, -40, 65], [], [25, 10, -50]]},
    calibration: {calibration: [[100, 100], [-100, 100], [100, 100]]},
    cube: {lutId: 'permutation'},
  }
  for (const [label, config] of Object.entries(settings)) {
    const table = texture(config)
    let changed = 0, maxCode = 0, maxSpread = 0, maxDE = 0
    for (let x = 0; x < 256; x++) {
      const actual = trilinear(table, x, x, x)
      if (actual.some(v => x !== v)) changed++
      maxSpread = Math.max(maxSpread, Math.max(...actual) - Math.min(...actual))
      maxCode = Math.max(maxCode, ...actual.map(v => Math.abs(v - x)))
      maxDE = Math.max(maxDE, deltaE(lab(x, x, x), lab(...actual)))
    }
    console.log('Neutral', label, {changed, maxCode, maxSpread, maxDE})
    assert.equal(changed, 0)
  }
}

function group() {
  return {count: 0, changed: 0, maxCode: 0, codeSum: 0, deSum: 0, maxDE: 0, worst: [], over1: 0}
}
function add(stats, r, g, b, expected, actual, error) {
  stats.count++
  const total = error[r] + error[g] + error[b]
  if (!total) return
  stats.changed++
  stats.codeSum += total
  stats.maxCode = Math.max(stats.maxCode, error[r], error[g], error[b])
  const ref = lab(expected[r], expected[g], expected[b])
  const observed = lab(actual[r], actual[g], actual[b])
  const de = deltaE(ref, observed)
  stats.deSum += de
  if (de > 1) stats.over1++
  if (de > stats.maxDE) {
    stats.maxDE = de
    stats.worst = [r, g, b]
  }
}

function exposure(ev) {
  const gain = 2 ** ev
  const table = texture({exposure: ev})
  const expected = linear.map(y => quantize(encode(Math.min(1, y * gain))))
  const clipped = linear.map(y => y * gain > 1)
  // An exposure-only LUT is separable. Verify all 35,937 nodes before
  // replacing the eight-corner sum with its exact 1D form per channel.
  const channel = Array.from({length: LUT_SIZE}, (_, i) => table[offset(i, i, i)])
  for (let b = 0; b <= last; b++) for (let g = 0; g <= last; g++) for (let r = 0; r <= last; r++) {
    const i = offset(r, g, b)
    assert.ok(table[i] === channel[r] && table[i+1] === channel[g] && table[i+2] === channel[b])
  }
  const actual = linear.map((_, i) => {
    const [j, w] = axis(table, i)
    return quantize(lerp(channel[j], channel[j+1], w))
  })
  const error = actual.map((v, i) => Math.abs(v - expected[i]))
  const rgb = [group(), group()], ramp = [group(), group()]
  for (let r = 0; r < 256; r++) {
    assert.deepEqual(trilinear(table, r, r, r), Array(3).fill(actual[r]))
    add(ramp[+clipped[r]], r, r, r, expected, actual, error)
    for (let g = 0; g < 256; g++) for (let b = 0; b < 256; b++) {
      const stats = rgb[+(clipped[r] || clipped[g] || clipped[b])]
      add(stats, r, g, b, expected, actual, error)
    }
  }
  assert.equal(rgb[0].count + rgb[1].count, 256 ** 3)
  if (ev === 0) assert.equal(rgb[0].changed, 0)
  for (const [scope, groups] of Object.entries({ramp, rgb})) {
    for (const [clip, stats] of groups.entries()) {
      const {count, changed, codeSum, maxCode, deSum, maxDE, over1, worst} = stats
      if (!count) continue
      assert.ok(Number.isFinite(deSum))
      console.log([ev, scope, clip ? 'clipped' : 'inside', count, changed, (codeSum/(3*count)).toFixed(6),
        maxCode, (deSum/count).toFixed(6), maxDE.toFixed(5), over1, worst.join('/')].join('\t'))
    }
  }
  console.log('Worst channel input(s)', error.flatMap((e, i) => e && e === Math.max(...error) ? [i] : []))
}

console.log('LUT storage', useFloat32 ? 'float32' : 'float16', uniform ? 'uniform' : 'render')
neutrals()
console.log('EV\tsample\tclass\tpixels\tchanged\tMAE\tmaxCode\tmeanDE\tmaxDE\tDE>1\tworstRGB')
for (const ev of [-2, -1, 0, 1, 2, 4]) exposure(ev)
let peak = 0, sum = 0
for (let i = 0; i <= 500; i++) {
  const gain = 2 ** (i / 100)
  const table = texture({exposure: i / 100})
  for (let x = 0; x < 256; x++) {
    const expected = quantize(encode(linear[x] * gain))
    const actual = trilinear(table, x, x, x)
    const error = Math.abs(expected - actual[0])
    assert.equal(actual[0], actual[1])
    assert.equal(actual[1], actual[2])
    peak = Math.max(peak, error)
    sum += error
  }
}
console.log('0 through +5 EV in 0.01 stops, neutral ramp', {peak, mae: sum / (501 * 256)})
if (!uniform) assert.ok(peak <= 1)
