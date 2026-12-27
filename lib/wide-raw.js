import {decodeRaw} from './raw.js'

// Redevelop the sensor data in P3. Re-encoding a processed sRGB preview would
// permanently lose the extra colors, even with a Display P3 profile attached.
export function decodeWideRaw(blob) {
  return decodeRaw(blob, 'display-p3')
}
