// Exercise the shipped WebAssembly and read rendered color values, including
// controls that only have meaning in combination (grading hue, balance, LUT).
import assert from 'node:assert/strict'

const primaries = ['Red', 'Green', 'Blue']
const spread = rgb => Math.max(...rgb) - Math.min(...rgb)
const lightness = rgb => (Math.max(...rgb) + Math.min(...rgb)) / 2
const warmth = ([r, , b]) => r - b
const angle = ([r, g, b]) => Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b)
const hueShift = source => color => Math.sin(angle(color) - angle(source))

function band(name, i, values) {
  const bands = []
  bands[i] = values
  return {[name]: bands}
}

export function auditControls(lut, rgb, lutId) {
  const checked = new Set()
  function check(name, from, to, point, measure) {
    const a = rgb(lut(from), ...point)
    const b = rgb(lut(to), ...point)
    assert.ok([...a, ...b].every(x => x >= 0 && x <= 1), name)
    assert.ok(measure(b) - measure(a) > 1 / 255, `${name} changed [${a}] to [${b}]`)
    checked.add(name)
  }

  const gray = [16, 16, 16]
  check('Exposure', {exposure: -1}, {exposure: 1}, gray, lightness)
  for (const [key, level] of Object.entries({contrast: 22, highlights: 23, shadows: 8, whites: 29, blacks: 3})) {
    check(key, {[key]: -60}, {[key]: 60}, [level, level, level], lightness)
  }
  check('Temperature', {temperature: -50}, {temperature: 50}, gray, warmth)
  check('Tint', {tint: -50}, {tint: 50}, gray, ([r, g, b]) => (r + b) / 2 - g)
  for (const key of ['vibrance', 'saturation']) {
    check(key, {[key]: -70}, {[key]: 70}, [18, 15, 12], spread)
  }

  for (const [i, color] of ['RGB', ...primaries].entries()) {
    const curve = y => band('curves', i, [[0, 0], [0.5, y], [1, 1]])
    check(`${color} curve`, curve(0.3), curve(0.7), gray, c => c[Math.max(i - 1, 0)])
  }

  const centers = {
    Red: [24, 8, 8], Orange: [24, 16, 8], Yellow: [24, 24, 8], Green: [8, 24, 8],
    Aqua: [8, 24, 24], Blue: [8, 8, 24], Purple: [16, 8, 24], Magenta: [24, 8, 24]
  }
  for (const [i, name] of Object.keys(centers).entries()) {
    const point = centers[name]
    const at = (h, s, l) => band('hsl', i, [h, s, l])
    check(`HSL ${name} hue`, at(-60, 0, 0), at(60, 0, 0), point, hueShift(point))
    check(`HSL ${name} saturation`, at(0, -60, 0), at(0, 60, 0), point, spread)
    check(`HSL ${name} luminance`, at(0, 0, -60), at(0, 0, 60), point, lightness)
  }

  for (const [i, name] of ['Shadows', 'Midtones', 'Highlights'].entries()) {
    const point = Array(3).fill([5, 16, 27][i])
    const at = (h, s, l) => band('grading', i, [h, s, l])
    check(`Grade ${name} hue`, at(240, 40, 0), at(0, 40, 0), point, warmth)
    check(`Grade ${name} saturation`, at(0, 0, 0), at(0, 40, 0), point, spread)
    check(`Grade ${name} luminance`, at(0, 0, -50), at(0, 0, 50), point, lightness)
  }
  const grading = [[240, 50, 0], [0, 0, 0], [0, 50, 0]]
  check('Grading balance', {grading, balance: -90}, {grading, balance: 90}, gray, warmth)

  for (const [i, name] of primaries.entries()) {
    const point = [14, 14, 14]
    point[i] = 20
    const at = (h, s) => band('calibration', i, [h, s])
    check(`${name} primary hue`, at(-60, 0), at(60, 0), point, hueShift(point))
    check(`${name} primary saturation`, at(0, -60), at(0, 60), point, spread)
  }

  // The caller installs a test cube that swaps red and blue.
  check('LUT selection', {}, {lutId}, [8, 16, 24], warmth)
  check('LUT amount', {lutId, lutAmount: 20}, {lutId, lutAmount: 80}, [8, 16, 24], warmth)
  assert.equal(checked.size, 56)
  console.log(`Verified ${checked.size} color controls on LUT output — ${[...checked].join(', ')}.`)
}
