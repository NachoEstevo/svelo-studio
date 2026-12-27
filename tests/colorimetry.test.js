import assert from 'node:assert/strict'
import test from 'node:test'
import { lab, deltaE00 } from '../lib/colorimetry.js'

function near(actual, expected, tolerance = 0.00005) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`)
}

test('sRGB primaries convert to CIELAB under D65', () => {
  // D65 chromaticity (0.3127, 0.3290), using the W3C sRGB-to-XYZ matrix.
  for (const [color, expected] of [
    [[255, 0, 0], [53.2371, 80.0901, 67.2033]],
    [[0, 255, 0], [87.7355, -86.1816, 83.1866]],
    [[0, 0, 255], [32.3009, 79.1953, -107.8555]],
  ]) {
    const actual = lab(...color)
    actual.forEach((v, i) => near(v, expected[i]))
    assert.equal(deltaE00(actual, actual), 0)
  }
})

test('all 256 grays preserve neutrality and lightness rises across the sRGB toe', () => {
  let previous = -1
  for (let code = 0; code < 256; code++) {
    const [l, a, b] = lab(code, code, code)
    assert.equal(a, 0)
    assert.equal(b, 0)
    assert.ok(l > previous)
    previous = l
  }
  near(lab(10, 10, 10)[0], 2.74175)
  near(lab(11, 11, 11)[0], 3.02291)
  near(lab(128, 128, 128)[0], 53.58501)
  assert.deepEqual(lab(0, 0, 0), [0, 0, 0])
  assert.deepEqual(lab(255, 255, 255), [100, 0, 0])
  assert.equal(deltaE00(lab(0, 0, 0), lab(255, 255, 255)), 100)
})

test('Lab samples reject missing, nonnumeric and out-of-range channels', () => {
  for (const code of [-1, 256, 1.5, NaN, Infinity, null, undefined, '8']) {
    assert.throws(() => lab(128, code, 0), RangeError)
  }
})

test('CIEDE2000 agrees with published values, including zero chroma and hue wrap', () => {
  // Sharma, Wu & Dalal, https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/
  for (const [first, second, expected] of [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
  ]) {
    near(deltaE00(first, second), expected)
    near(deltaE00(second, first), expected)
  }
  const wrap = deltaE00([60, 40, -0.001], [60, 40, 0.001])
  assert.ok(wrap > 0 && wrap < 0.002)
})

test('P3 primaries use their native gamut and a D65 reference white', () => {
  // Independent values derived from P3 xy primaries and D65 chromaticity.
  for (const [rgb, expected] of [
    [[255, 0, 0], [54.96656, 94.09255, 94.76993]],
    [[0, 255, 0], [86.59007, -115.28049, 107.67803]],
    [[0, 0, 255], [33.83393, 81.70891, -111.27878]],
  ]) {
    lab(...rgb, 'display-p3').forEach((v, i) => near(v, expected[i]))
  }
  for (let n = 0; n < 256; n++) {
    near(deltaE00(lab(n,n,n),lab(n,n,n,'display-p3')), 0)
  }
  // This pair represents one color, rounded to integer codes in each space.
  assert.ok(deltaE00(lab(102,178,77,'display-p3'),lab(71,180,59)) < .25)
})
