import test from 'node:test'
import assert from 'node:assert/strict'
import { autoTone, defaults, full, newEdits, record, styleFrom } from '../lib/settings.js'
import { dragCrop, fitCrop, newMask, orientedRatio, transform } from '../lib/geo.js'
import { readExif } from '../lib/exif.js'

function near(actual, expected) {
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(Math.abs(actual[key] - value) < 1e-10, key + ' expected ' + value + ', got ' + actual[key])
  }
}

test('history skips unchanged snapshots and only discards redo on a new edit', () => {
  const data = newEdits()
  const s = defaults()
  assert.equal(record(data, s, 'unchanged'), false)
  s.exposure = 1
  record(data, s, 'light')
  s.temperature = 30
  record(data, s, 'warm')
  data.cursor = 1
  const branch = structuredClone(data.history[1].settings)
  assert.equal(record(data, branch, 'unchanged'), false)
  assert.equal(data.history[2].label, 'warm')
  branch.temperature = -20
  assert.equal(record(data, branch, 'cool'), true)
  assert.equal(data.cursor, 2)
  assert.deepEqual(data.history.map(entry => entry.label), ['Original', 'light', 'cool'])
})

test('one resize gesture preserves the original and never replaces a different edit or undo branch', () => {
  const data = newEdits(), group = {}
  const resize = amount => record(data, {...defaults(), heals:[{radius:amount}]}, 'Size', group)
  resize(20)
  resize(25)
  assert.equal(data.cursor,1)
  assert.equal(data.history[1].settings.heals[0].radius,25)
  record(data, {...defaults(), contrast:5}, 'Light')
  resize(30)
  assert.equal(data.cursor,3)
  data.cursor=2
  resize(40)
  assert.deepEqual(data.history.map(entry=>entry.label),['Original','Size','Light','Size'])
  assert.equal(data.history[3].settings.heals[0].radius,40)
})

test('history protects the original and retains the newest 80 edits', () => {
  const data = newEdits()
  const original = data.history[0]
  for (let i = 1; i <= 90; i++) record(data, { ...defaults(), contrast: i }, 'contrast')
  assert.equal(data.history.length, 81)
  assert.equal(data.cursor, 80)
  assert.equal(data.history[0], original)
  assert.equal(data.history[1].settings.contrast, 11)
  assert.equal(data.history.at(-1).settings.contrast, 90)
})

test('nested adjustments and masks are isolated across snapshots and photos', () => {
  const data = newEdits()
  const s = defaults()
  s.curves[1].splice(1, 0, [.3, .4])
  s.masks.push(newMask('radial', s.crop))
  record(data, s, 'portrait')
  s.curves[1][1][1] = .7
  s.masks[0].exposure = 2
  s.crop.x = .25
  const saved = data.history[1].settings
  assert.equal(saved.curves[1][1][1], .4)
  assert.equal(saved.masks[0].exposure, 0)
  assert.equal(saved.crop.x, 0)
  assert.deepEqual(data.history[0].settings, defaults())
  assert.deepEqual(saved.curves[0], [[0, 0], [1, 1]])
})

test('copying a style preserves color and detail without geometry or local masks', () => {
  const s = defaults()
  s.crop.w = .8
  s.masks.push(newMask('linear', s.crop))
  s.hsl[3][1] = -20
  s.sharpen = 35
  const style = styleFrom(s)
  for (const key of ['rotation', 'flipX', 'flipY', 'straighten', 'crop', 'masks']) {
    assert.equal(key in style, false)
    assert.ok(key in s)
  }
  assert.equal(style.sharpen, 35)
  s.hsl[3][1] = 0
  assert.equal(style.hsl[3][1], -20)
})

test('auto tone limits extreme exposure changes and reads all three histograms', () => {
  const bins = new Uint32Array(768)
  bins[0] = 100
  assert.equal(autoTone(bins).exposure, 1.25)
  bins[256 + 116] = 100
  bins[512 + 255] = 100
  const tone = autoTone(bins)
  assert.equal(tone.exposure, 0)
  assert.ok(tone.highlights < 0 && tone.shadows > 0)
})

test('fitting a square crop accounts for orientation and preserves the center when possible', () => {
  const photo = { width: 6000, height: 4000 }
  for (const rotation of [0, 180]) {
    const aspect = orientedRatio(photo, { rotation })
    near(fitCrop(full(), 1 / aspect), { x: 1/6, y: 0, w: 2/3, h: 1 })
  }
  for (const rotation of [90, 270]) {
    const aspect = orientedRatio(photo, { rotation })
    near(fitCrop(full(), 1 / aspect), { x: 0, y: 1/6, w: 1, h: 2/3 })
  }
  const corner = { x: .9, y: .1, w: .1, h: .2 }
  near(fitCrop(corner, .5), { x: .5, y: 0, w: .5, h: 1 })
  assert.deepEqual(fitCrop(corner, 0), corner)
})

test('moving and resizing a free crop respects boundaries and its opposite anchor', () => {
  const start = Object.freeze({ x: .2, y: .3, w: .4, h: .2 })
  near(dragCrop(start, 'move', -2, 2, 0, .05, .05), { x: 0, y: .8, w: .4, h: .2 })
  near(dragCrop(start, 'nw', -.4, .4, 0, .05, .05), { x: 0, y: .45, w: .6, h: .05 })
  near(dragCrop(start, 's', .9, .9, 0, .05, .05), { x: .2, y: .3, w: .4, h: .7 })
})

test('locked crop sides expand symmetrically and corners stop at the first boundary', () => {
  const start = { x: .2, y: .05, w: .4, h: .2 }
  near(dragCrop(start, 'e', .5, 0, 2, .05, .05), { x: .2, y: 0, w: .6, h: .3 })
  near(dragCrop(start, 'se', .01, .9, 2, .05, .05), { x: .2, y: .05, w: .8, h: .4 })
  near(dragCrop(start, 'nw', .8, 0, 2, .05, .05), { x: .5, y: .2, w: .1, h: .05 })
})

test('new masks are centered on the visible crop in full-image coordinates', () => {
  const crop = { x: .1, y: .2, w: .4, h: .5 }
  near(newMask('radial', crop), { x: .3, y: .45, dx: .108, dy: .15 })
  near(newMask('linear', crop), { x: .3, y: .45, dx: 0, dy: -.135 })
})

test('quarter turns rotate the crop, mask vectors and mirror axes together', () => {
  const s = defaults()
  s.crop = { x: .125, y: .25, w: .5, h: .25 }
  s.flipX = true
  s.masks = [
    { type: 'linear', x: .25, y: .625, dx: -.25, dy: .125 },
    { type: 'radial', x: .25, y: .625, dx: .125, dy: .25 },
  ]
  const initial = structuredClone(s)
  transform(s, 'right')
  assert.equal(s.rotation, 90)
  assert.ok(!s.flipX && s.flipY)
  near(s.crop, { x: .5, y: .125, w: .25, h: .5 })
  near(s.masks[0], { x: .375, y: .25, dx: -.125, dy: -.25 })
  near(s.masks[1], { x: .375, y: .25, dx: .25, dy: .125 })
  transform(s, 'left')
  assert.deepEqual(s, initial)
})

test('mirrors invert straightening and gradient direction while keeping radial sizes positive', () => {
  const s = defaults()
  s.straighten = 12
  s.crop = { x: .125, y: .25, w: .5, h: .25 }
  s.masks = [
    { type: 'linear', x: .25, y: .375, dx: .25, dy: -.125 },
    { type: 'radial', x: .25, y: .375, dx: .125, dy: .25 },
  ]
  transform(s, 'flipX')
  assert.equal(s.straighten, -12)
  near(s.crop, { x: .375, y: .25 })
  near(s.masks[0], { x: .75, y: .375, dx: -.25, dy: -.125 })
  transform(s, 'flipY')
  assert.equal(s.straighten, 12)
  near(s.crop, { x: .375, y: .5 })
  near(s.masks[0], { x: .75, y: .625, dx: -.25, dy: .125 })
  near(s.masks[1], { x: .75, y: .625, dx: .125, dy: .25 })
})

// Minimal TIFF payload with camera strings and an EXIF subdirectory, no image data.
function metadata(le) {
  const bytes = Buffer.alloc(200)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = (i, n) => view.setUint16(i, n, le)
  const u32 = (i, n) => view.setUint32(i, n, le)
  function field(i, tag, type, count, value) {
    u16(i, tag)
    u16(i + 2, type)
    u32(i + 4, count)
    if (type === 3) u16(i + 8, value)
    else u32(i + 8, value)
  }

  bytes.write(le ? 'II' : 'MM')
  u16(2, 42)
  u32(4, 8)
  u16(8, 4)
  field(10, 0x010f, 2, 6, 120)
  bytes.write('Canon', 120)
  field(22, 0x0110, 2, 7, 130)
  bytes.write('EOS R6', 130)
  field(34, 0x013b, 2, 5, 140)
  bytes.write('Test', 140)
  field(46, 0x8769, 4, 1, 64)
  u16(64, 4)
  field(66, 0x8827, 3, 1, 1600)
  field(78, 0x829a, 5, 1, 150)
  u32(150, 1)
  u32(154, 8000)
  field(90, 0x829d, 5, 1, 160)
  u32(160, 12)
  u32(164, 10)
  field(102, 0x920a, 5, 1, 170)
  u32(170, 50)
  u32(174, 1)
  return bytes
}

const headers = {
  jpeg: Buffer.from('ffd8ffe000040000ffe100d0457869660000', 'hex'),
  png: Buffer.from('89504e470d0a1a0a000000c865584966', 'hex'),
  webp: Buffer.from('52494646d40000005745425045584946c8000000', 'hex'),
}

for (const [type, header] of Object.entries(headers)) {
  test(type + ' reads EXIF in either TIFF byte order with display units', async () => {
    for (const le of [true, false]) {
      const tags = await readExif(new Blob([header, metadata(le)]))
      assert.deepEqual(tags, {
        model: 'Canon EOS R6', author: 'Test', iso: 'ISO 1600',
        shutter: '1/8000 s', aperture: 'f/1.2', lens: '50 mm',
      })
    }
  })
}

test('missing, truncated and invalid EXIF values do not break imports', async () => {
  const empty = { iso: '', shutter: '', aperture: '', lens: '', model: '', author: '' }
  assert.deepEqual(await readExif(new Blob()), empty)
  assert.deepEqual(await readExif(new Blob([headers.jpeg, metadata(true).subarray(0, 8)])), empty)
  const data = metadata(true)
  data.writeUInt32LE(0, 154)
  const tags = await readExif(new Blob([headers.jpeg, data]))
  assert.equal(tags.shutter, '')
  assert.equal(tags.aperture, 'f/1.2')
})

test('only the initial demonstration receives a reversible sample grade', () => {
  const data = newEdits('demo-1')
  assert.equal(data.cursor, 1)
  assert.deepEqual(data.history[0].settings, defaults())
  assert.equal(newEdits('local-photo').cursor, 0)
  assert.equal(newEdits('demo-2').cursor, 0)
})

import {historyLabel} from '../lib/history.js'
test('First-build history stays readable without rewriting filenames or saved names',()=>{
  assert.equal(historyLabel('Luz andina'),'Andean light')
  assert.equal(historyLabel('Curva · Rojo'),'Tone curve · Red')
  assert.equal(historyLabel('Saturación · Sombras'),'Saturation · Shadows')
  assert.equal(historyLabel('Estilo · Medianoche'),'Preset · Midnight')
  assert.equal(historyLabel('Estilo · Medianoche',[['Medianoche',{}]]),'Preset · Medianoche')
  assert.equal(historyLabel('LUT · Sombras · 2025'),'LUT · Sombras · 2025')
  assert.equal(historyLabel('Sync from Sombras.jpg'),'Sync from Sombras.jpg')
})
