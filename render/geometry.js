import {opticsBounds} from '../lib/optics.js'
const full = { x: 0, y: 0, w: 1, h: 1 }

export function sourceSize(source) {
  return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height }
}

export function dimensions(w, h, settings = {}) {
  if (settings.rotation % 180) [w, h] = [h, w]
  const crop = settings.crop ?? full
  return { width: Math.max(1, Math.round(w * crop.w)), height: Math.max(1, Math.round(h * crop.h)) }
}

// The UI works in the upright, uncropped image. Convert back through straighten,
// mirrors and quarter turns in that order. The shader and tile bounds share this matrix.
export function geometry(w, h, settings, uncropped = false) {
  const turns = (((settings.rotation || 0) / 90) % 4 + 4) % 4
  const ratio = turns % 2 ? h / w : w / h
  const angle = (settings.straighten || 0) * Math.PI / 180
  const c = Math.cos(angle), s = Math.sin(angle)
  const zoom = Math.abs(c) + Math.abs(s) * Math.max(ratio, 1 / ratio)
  const x = (settings.flipX ? -1 : 1) / zoom
  const y = (settings.flipY ? -1 : 1) / zoom

  function inverse(u, v) {
    const a = (u * c + v * s / ratio) * x
    const b = (v * c - u * s * ratio) * y
    switch (turns) {
      case 1: return [b, -a]
      case 2: return [-a, -b]
      case 3: return [-b, a]
      default: return [a, b]
    }
  }

  const crop = uncropped ? full : settings.crop ?? full
  const matrix = [...inverse(1, 0), ...inverse(0, 1)]
  const output = dimensions(w, h, { rotation: settings.rotation, crop })
  return { ...output, crop, matrix, ratio, optics:settings.optics, heals:settings.heals }
}

// Fetch just the source rectangle needed for this tile, including filter support.
// Integer source bounds keep sampling continuous at the seams.
export function sourceBounds(view, tile, w, h, halo) {
  if(view.heals?.length||view.optics&&Object.values(view.optics).some(Boolean))return opticsBounds(view,tile,w,h,halo)
  const { crop, width, height, matrix: [a, b, c, d] } = view
  const u = crop.x + (tile.x + tile.w * 0.5) * crop.w / width - 0.5
  const v = crop.y + (tile.y + tile.h * 0.5) * crop.h / height - 0.5
  const centerX = (a * u + c * v + 0.5) * w
  const centerY = (b * u + d * v + 0.5) * h
  const rx = (Math.abs(a) * tile.w * crop.w / width + Math.abs(c) * tile.h * crop.h / height) * w * 0.5
  const ry = (Math.abs(b) * tile.w * crop.w / width + Math.abs(d) * tile.h * crop.h / height) * h * 0.5
  const x = Math.max(0, Math.floor(centerX - rx) - halo)
  const y = Math.max(0, Math.floor(centerY - ry) - halo)
  return {
    x, y,
    w: Math.min(w, Math.ceil(centerX + rx) + halo) - x,
    h: Math.min(h, Math.ceil(centerY + ry) + halo) - y,
  }
}
