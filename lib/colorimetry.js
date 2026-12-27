// Decode once for byte-based color sampling and the exhaustive color audit.
const linear = Array.from({length: 256}, (_, code) => {
  const x = code / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
})
const f = t => t > (6 / 29) ** 3 ? Math.cbrt(t) : t * 841 / 108 + 4 / 29

// Display P3 shares the sRGB transfer curve, with a different D65 XYZ matrix.
// https://www.w3.org/TR/css-color-4/#color-conversion-code
const srgbXYZ = [
  0.4123907992659595, 0.3575843393838780, 0.1804807884018343,
  0.2126390058715104, 0.7151686787677559, 0.0721923153607337,
  0.0193308187155919, 0.1191947797946260, 0.9505321522496606,
]
const p3XYZ = [
  608311 / 1250200, 189793 / 714400, 198249 / 1000160,
  35783 / 156275, 247089 / 357200, 198249 / 2500400,
  0, 32229 / 714400, 5220557 / 5000800,
]

export function lab(red, green, blue, space = 'srgb') {
  const r = linear[red], g = linear[green], b = linear[blue]
  if (!Number.isInteger(red) || !Number.isInteger(green) || !Number.isInteger(blue) ||
      r === undefined || g === undefined || b === undefined) {
    throw new RangeError('Expected 8-bit RGB values.')
  }
  const m = space === 'display-p3' ? p3XYZ : srgbXYZ
  const x = f((m[0] * r + m[1] * g + m[2] * b) / (0.3127 / 0.3290))
  const y = f(m[3] * r + m[4] * g + m[5] * b)
  const z = f((m[6] * r + m[7] * g + m[8] * b) / (0.3583 / 0.3290))
  const neutral = red === green && green === blue
  return [116 * y - 16, neutral ? 0 : 500 * (x - y), neutral ? 0 : 200 * (y - z)]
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

// Both samples must share the same reference white.
// Sharma, Wu & Dalal, https://doi.org/10.1002/col.20070
export function deltaE00([l1, a1, b1], [l2, a2, b2]) {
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
