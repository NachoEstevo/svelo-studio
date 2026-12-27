import {decodeRaw} from './raw.js'

// Legacy camera edits predate the scene-linear pipeline. Redevelop their
// sensor data in P3 so the wider export recovers the original color range.
export function decodeWideRaw(blob,signal) {
  return decodeRaw(blob,'display-p3',{signal})
}

export async function exportSource(source,options,library,id) {
  if (options.colorSpace==='display-p3'&&source.raw16&&!source.scene&&!source.raster16)
    return decodeWideRaw(await library.original(id),options.signal)
  return source
}
