import { maskPlan } from './mask-links.js'
import { validSky } from './sky.js'
import { validPatch } from './patch.js'
import { defaults } from './settings.js'
import { maxPoints } from './points.js'

function expect(ok) {
  if (!ok) throw Error('Invalid editing settings in this project.')
}

const valid = (v,min,max) => Number.isFinite(v) && v >= min && v <= max
const vector = (v,n,min,max) => Array.isArray(v) && v.length === n && v.every(x => valid(x,min,max))
const matrix = (v,n,channels,min,max) => Array.isArray(v) && v.length === n && v.every(x => vector(x,channels,min,max))
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v)

// Refuse unexpected types and reserved fields before any data reaches the UI.
function checkTree(value, depth = 0) {
  expect(depth < 16)
  if (Array.isArray(value)) return value.forEach(v => checkTree(v,depth+1))
  if (plain(value)) {
    for (const [k,v] of Object.entries(value)) {
      expect(!['constructor','prototype','__proto__'].includes(k))
      checkTree(v,depth+1)
    }
    return
  }
  expect(value === null || typeof value === 'boolean' ||
    typeof value === 'string' && (value.length <= 4096 || value.startsWith('data:image/png;base64,') || value.startsWith('data:image/jpeg;base64,')) || valid(value,-1e7,1e7))
}

function validMask(m) {
  expect(plain(m) && ['radial','linear','brush'].includes(m.type))
  expect(typeof m.enabled === 'boolean' && typeof m.invert === 'boolean')
  if (m.anchor !== undefined) expect(m.type==='brush'&&m.anchor==='photo')
  if (m.bitmapTransform !== undefined) expect(vector(m.bitmapTransform,6,-1,1))
  if (m.bitmap) expect(typeof m.bitmap === 'string' && m.bitmap.startsWith('data:image/png;base64,iVBORw0KGgo'))
  if (m.type === 'brush') {
    expect(Array.isArray(m.strokes ?? []))
    for (const stroke of m.strokes ?? []) {
      expect(plain(stroke) && ['add','erase','intersect'].includes(stroke.mode))
      expect(valid(stroke.size,.2,100) && valid(stroke.flow,1,100) && valid(stroke.feather,0,100))
      expect(Array.isArray(stroke.points) && stroke.points.length && stroke.points.every(p => vector(p,3,-1,2)))
    }
  }
  if(m.density!==undefined)expect(valid(m.density,0,100))
  for(const key of ['highlights','tint'])if(m[key]!==undefined)expect(valid(m[key],-100,100))
  if (m.range) {
    expect(valid(m.range.low,0,100) && valid(m.range.high,0,100) && valid(m.range.hue,0,360))
    expect(valid(m.range.width,1,180) && valid(m.range.softness,0,100))
  }
  for (const key of ['x','y','dx','dy']) expect(valid(m[key],-10,10))
  for (const key of ['feather','exposure','contrast','temperature','saturation','shadows']) expect(valid(m[key],-100,100))
}

function checkSettings(stored) {
  expect(plain(stored))
  const base = defaults(), s = {...base,...stored}
  for (const [name,value] of Object.entries(s)) {
    expect(Object.hasOwn(base,name))
    if (name==='kelvin') expect(value===0||valid(value,2000,25000))
    else if (typeof base[name] === 'number') expect(valid(value,-360,360))
    if (typeof base[name] === 'boolean') expect(typeof value === 'boolean')
    if (Array.isArray(base[name])) expect(Array.isArray(value))
  }
  expect(typeof s.cameraProfile==='string' && /^(?:embedded|[0-9a-f]{64})?$/.test(s.cameraProfile))
  expect(s.cameraProfile || !(s.hueSatMap || s.profileExposure || s.profileLook || s.profileTone))
  for (const key of ['sharpen','masking','denoise','colorNoise','noiseDetail','noiseScale']) expect(valid(s[key],0,100))
  expect(valid(s.radius,.5,3))
  expect(valid(s.wbTint,-150,150))
  expect(valid(s.rolloff,0,100) && valid(s.recovery,0,100) && valid(s.reconstruction,0,100))
  expect(valid(s.exposure,-5,5) && valid(s.straighten,-45,45) && [0,90,180,270].includes(s.rotation))
  expect(typeof s.lutId === 'string' && s.lutId.length <= 128 && valid(s.lutAmount,0,100))
  expect(plain(s.crop))
  const {x,y,w,h} = s.crop
  expect(valid(x,-1e-6,1) && valid(y,-1e-6,1) && valid(w,Number.EPSILON,1.000001) && valid(h,Number.EPSILON,1.000001) && x+w <= 1.000001 && y+h <= 1.000001)
  expect(matrix(s.hsl,8,3,-100,100) && matrix(s.grading,3,3,-100,360) && matrix(s.calibration,3,2,-100,100))
  expect(s.curves.length === 4 && s.curves.every(c => Array.isArray(c) && c.length >= 2 && c.every(p => vector(p,2,0,1))))
  expect(plain(s.mono) && typeof s.mono.enabled === 'boolean')
  for (const k of ['red','green','blue']) expect(valid(s.mono[k],0,100))
  expect(s.points.length <= maxPoints)
  for (const p of s.points) {
    expect(plain(p) && typeof p.skin === 'boolean' && typeof p.enabled === 'boolean')
    expect(Number.isInteger(p.mask) && p.mask >= -1 && p.mask < s.masks.length)
    expect(p.recoverTexture===undefined || (p.skin && typeof p.recoverTexture==='boolean'))
    expect(p.space===undefined||p.space==='display-p3')
    expect(vector(p.rgb,3,0,255) && valid(p.hue,-180,180) && valid(p.hueRange,1,180))
    expect(valid(p.chroma,-100,100) && valid(p.lightness,-100,100))
    for (const k of ['amount','uniformHue','uniformChroma','uniformLight','chromaRange','lightRange','softness']) {
      expect(valid(p[k],0,100))
    }
  }
  if (Object.hasOwn(s,'optics')) {
    expect(plain(s.optics))
    for (const key of ['distortion','vertical','horizontal','redCA','blueCA']) expect(valid(s.optics[key],-100,100))
  }
  if (s.heals) {
    expect(s.heals.length <= 16)
    for (const h of s.heals) {
      expect(plain(h) && validPatch(h) && typeof h.enabled === 'boolean')
      for (const key of ['x','y','sx','sy']) expect(valid(h[key],-1e-6,1.000001))
      for (const key of ['radius','feather','opacity','match']) expect(valid(h[key],0,100))
    }
  }
  expect(s.masks.length <= 6)
  s.masks.forEach(validMask)
  expect(maskPlan(s.masks))
  if(s.sky!==null)expect(plain(s.sky)&&validSky(s.sky,s.masks))
}

export function validateHistory(data) {
  expect(plain(data) && Array.isArray(data.history) && data.history.length <= 81)
  expect(data.process===undefined||['scene','p3','rgb16','p3-16'].includes(data.process))
  expect(Number.isInteger(data.cursor) && data.cursor >= 0 && data.cursor < data.history.length)
  checkTree(data)
  for (const step of data.history) {
    expect(plain(step) && typeof step.label === 'string')
    checkSettings(step.settings)
    expect(data.process==='scene'||(!step.settings.cameraProfile&&!step.settings.rawDetail))
  }
}
