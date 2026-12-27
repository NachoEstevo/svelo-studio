import {readProfileMap,validateProfileMap} from './profile-map.js'
import {readProfileLook,validateProfileLook} from './profile-look.js'

// DNG 1.7.1, chapters 4 and 6. Keep both lights in file order so reversed
// pairs and non-tungsten calibrations stay associated with their matrices.
const kelvin = new Map([
  [1,5500], [2,4150], [3,2850], [4,5500], [9,5500], [10,6500], [11,7500],
  [12,6400], [13,5050], [14,4150], [15,3525], [16,2925],
  [17,2856], [18,4874], [19,6774], [20,5503], [21,6504], [22,7504], [23,5003], [24,3200],
])
const maxSize = 16 * 1024 * 1024
const invalidText = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/
const d50 = [.9642,1,.8249]
const identity = [1,0,0,0,1,0,0,0,1]

function expect(ok, reason = 'Invalid or incomplete camera profile.') {
  if (!ok) throw Error(reason)
}

function validText(value) {
  return typeof value === 'string' && value.length <= 256 && !!value.trim() && !invalidText.test(value)
}

// Compare full identifiers. Prefix matching could apply e.g. an X-T3 profile
// to an X-T30. Keep suffixes, decimal points and plus signs significant.
function modelKey(value) {
  if (!validText(value)) return ''
  return value.trim().toLowerCase()
    .replace(/^nikon corporation\s+/, 'nikon ')
    .replace(/^fuji\s+/, 'fujifilm ')
    .replace(/[\s_-]+/g, '')
}

export function cameraMatches(profile, model) {
  const key = modelKey(profile?.model)
  return !!key && key === modelKey(model)
}

function checkMatrix(matrix, forward) {
  expect(Array.isArray(matrix) && matrix.length === 9 && matrix.every(v => Number.isFinite(v) && Math.abs(v) <= 32))
  const [a,b,c,d,e,f,g,h,i] = matrix
  const det = a*(e*i-f*h) - b*(d*i-f*g) + c*(d*h-e*g)
  expect(Math.abs(det) > 1e-7, 'Singular camera matrix.')
  if (forward) {
    // ForwardMatrix maps unit camera white to D50, with rounding in SRATIONALs.
    expect([a+b+c,d+e+f,g+h+i].every((x,n) => Math.abs(x-d50[n]) < .01),
      'The forward matrix does not preserve D50 white.')
  }
}

function checkGains(gains) {
  expect(Array.isArray(gains) && gains.length === 3 &&
    [0,1,2].every(i => Number.isFinite(gains[i]) && gains[i] > 0 && gains[i] <= 32))
}

export function validateCameraProfile(profile, model) {
  expect(validText(profile?.name) && !!modelKey(profile.model))
  if (model !== undefined) expect(cameraMatches(profile,model), 'This profile belongs to a different camera model.')
  const {illuminants,temperatures,colorMatrices,forwardMatrices,analogBalance,calibrationMatrices} = profile
  expect([0,1,2,3].includes(profile.embedPolicy), 'Invalid profile embedding policy.')
  if (profile.calibrationSignature !== undefined) expect(validText(profile.calibrationSignature))
  if (profile.hueSatMap != null) validateProfileMap(profile.hueSatMap)
  if (profile.hueSatWarning !== undefined) expect(validText(profile.hueSatWarning) && !profile.hueSatMap)
  validateProfileLook(profile)
  if (profile.lookWarning !== undefined) expect(validText(profile.lookWarning))
  const pair = values => Array.isArray(values) && values.length === 2
  expect(pair(illuminants) && pair(temperatures) && pair(colorMatrices))
  expect(forwardMatrices === null || pair(forwardMatrices))
  if (calibrationMatrices !== undefined) expect(pair(calibrationMatrices))
  if (analogBalance !== undefined) checkGains(analogBalance)
  expect(temperatures[0] !== temperatures[1], 'Choose a profile with two distinct calibration temperatures.')
  for (let n=0; n<2; n++) {
    expect(kelvin.has(illuminants[n]) && temperatures[n] === kelvin.get(illuminants[n]),
      'Unsupported camera calibration illuminant.')
    checkMatrix(colorMatrices[n],false)
    if (forwardMatrices) checkMatrix(forwardMatrices[n],true)
    if (calibrationMatrices) checkMatrix(calibrationMatrices[n],false)
  }
  return profile
}

// Supply a fixed XYZ-to-camera basis to the decoder's default path, which
// lacks a profile interpolator. Keep this separate from profile selection.
function cameraBasis(metadata,n,cm) {
  const cc = metadata.calibrationMatrices?.[n] ?? identity
  const gains = metadata.analogBalance ?? [1,1,1]
  checkGains(gains)
  checkMatrix(cm)
  checkMatrix(cc)
  const basis = cm.map((_,i) => {
    const j = i%3, k = i-j
    return gains[k/3]*(cc[k]*cm[j] + cc[k+1]*cm[j+3] + cc[k+2]*cm[j+6])
  })
  checkMatrix(basis)
  return basis
}

function directory(input, embedded) {
  const view = ArrayBuffer.isView(input)
    ? new DataView(input.buffer,input.byteOffset,input.byteLength)
    : new DataView(input)
  const length = view.byteLength
  expect(length >= 8)
  const order = view.getUint16(0)
  const le = order === 0x4949
  const word = p => view.getUint16(p,le)
  const uint = p => view.getUint32(p,le)
  const int = p => view.getInt32(p,le)
  const float = p => view.getFloat32(p,le)
  expect((le || order === 0x4d4d) && word(2) === (embedded ? 42 : 0x4352), 'Unrecognized camera profile header.')
  const start = uint(4)
  expect(start >= 8 && start+2 <= length)
  const count = word(start)
  const end = start+2+12*count+4
  expect(count <= 1024 && end <= length)
  const entries = new Map()
  for (let p=start+2; p<end-4; p+=12) {
    const id = word(p)
    expect(!entries.has(id), 'Repeated camera profile tag.')
    entries.set(id,p)
  }

  // Only dereference bounded, known payloads. In particular, never follow
  // pointers into image strips, private data or extra profiles.
  function payload(p, bytes) {
    if (bytes <= 4) return p+8
    const offset = uint(p+8)
    expect(offset >= 8 && offset+bytes <= length && (offset >= end || offset+bytes <= start))
    return offset
  }
  function text(id) {
    const p = entries.get(id)
    if (!p) return ''
    const n = uint(p+4)
    expect([1,2].includes(word(p+2)) && n >= 1 && n <= 1024)
    const offset = payload(p,n)
    const bytes = new Uint8Array(view.buffer,view.byteOffset+offset,n)
    expect(bytes[n-1] === 0)
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n-1))
  }
  function light(id) {
    const p = entries.get(id)
    expect(p && word(p+2) === 3 && uint(p+4) === 1, 'Choose a dual-illuminant camera profile.')
    return word(p+8)
  }
  function values(id, unsigned = false) {
    const p = entries.get(id)
    const n = unsigned ? 3 : 9
    expect(p && word(p+2) === (unsigned ? 5 : 10) && uint(p+4) === n,
      'A three-channel profile with two complete camera matrices is required.')
    const offset = payload(p,n*8)
    const read = unsigned ? uint : int
    return Array.from({length:n}, (_,i) => {
      const q = offset+8*i
      const denominator = read(q+4)
      expect(denominator !== 0, 'Invalid camera matrix denominator.')
      return read(q)/denominator
    })
  }

  if (embedded) {
    const version = entries.get(50706)
    expect(version && word(version+2) === 1 && uint(version+4) === 4 && view.getUint8(version+8) === 1)
    // ColorimetricReference 1 and 2 describe output-referred DNG data.
    const reference = entries.get(50879)
    if (reference) expect(word(reference+2) === 3 && uint(reference+4) === 1 && word(reference+8) === 0)
  }
  const policy = entries.get(50941)
  if (policy) expect(word(policy+2) === 4 && uint(policy+4) === 1)
  const metadata = {embedPolicy:policy ? uint(policy+8) : 0, model:text(50708).trim()}
  const signature = text(50932)
  if (signature) metadata.calibrationSignature = signature
  return {metadata,entries,text,light,values,word,uint,int,float,payload}
}

function dualProfile(tags, model, fallback) {
  const {metadata,entries,text,light,values} = tags
  const illuminants = [light(50778),light(50779)]
  const forward = entries.has(50964) || entries.has(50965)
  const profile = validateCameraProfile({
    ...metadata,
    name:text(50936).trim() || fallback,
    illuminants,
    temperatures:illuminants.map(id => kelvin.get(id)),
    colorMatrices:[values(50721),values(50722)],
    forwardMatrices:forward ? [values(50964),values(50965)] : null,
  },model)
  // A bad optional map must never discard usable camera calibration.
  // Explicit null distinguishes a checked file from an older matrix-only cache.
  profile.hueSatMap = null
  try {
    profile.hueSatMap = readProfileMap(tags)
  } catch {
    profile.hueSatWarning = 'Unsupported HueSatMap. Camera matrices are available.'
  }
  readProfileLook(tags,profile)
  return profile
}

export function parseCameraProfile(input, model) {
  expect(input?.byteLength <= maxSize, 'Choose a DCP up to 16 MiB.')
  return dualProfile(directory(input,false),model,'Camera profile')
}

export async function readProfileBytes(file) {
  expect(file?.size <= maxSize, 'Choose a DCP up to 16 MiB.')
  return file.arrayBuffer()
}

export async function readCameraProfile(file, model) {
  return parseCameraProfile(await readProfileBytes(file),model)
}

// Keep per-body calibration separate from the embedded profile. An external
// DCP may match the camera signature even if the embedded profile did not.
function sensorData({entries,values,text},temperatures) {
  const sensor = {}
  if (entries.has(50727)) {
    const gains = values(50727,true)
    checkGains(gains)
    if (gains.some(x => x !== 1)) sensor.analogBalance = gains
  }
  if (entries.has(50723) || entries.has(50724)) {
    const pair = [50723,50724].map(id => entries.has(id) ? values(id) : identity.slice())
    if (!entries.has(50722)) pair[1] = pair[0].slice()
    else if (!temperatures.every(Boolean) || temperatures[0] === temperatures[1]) return sensor
    else sensor.temperatures = temperatures
    if (pair.some(m => m.some((x,i) => x !== identity[i]))) {
      for (const matrix of pair) checkMatrix(matrix)
      sensor.calibrationMatrices = pair
      const signature = text(50931)
      if (signature) sensor.calibrationSignature = signature
    }
  }
  return sensor
}

// Metadata is optional and must never prevent a normal RAW decode.
export function readDngCamera(input, model) {
  const result = {}
  try {
    const tags = directory(input,true)
    const {metadata,entries,light,values} = tags
    if (!modelKey(metadata.model) || model !== undefined && !cameraMatches(metadata,model)) return result
    const temperatures = [50778,50779].map(id => entries.has(id) ? kelvin.get(light(id)) : null)
    const sensor = sensorData(tags,temperatures)
    if (sensor.analogBalance || sensor.calibrationMatrices) result.sensorCalibration = sensor
    if (sensor.analogBalance) metadata.analogBalance = sensor.analogBalance
    if (sensor.calibrationMatrices && sensor.calibrationSignature === metadata.calibrationSignature) {
      metadata.calibrationMatrices = sensor.calibrationMatrices
    }
    const distance = temperatures.map(k => k ? Math.abs(k-6504) : Infinity)
    const n = entries.has(50722) && distance[1] < distance[0] ? 1 : 0
    result.xyzToCamera = cameraBasis(metadata,n,values(50721+n))
    if (entries.has(50722)) result.embeddedProfile = dualProfile(tags,model,'Embedded DNG')
  } catch { /* A damaged profile can still leave a usable single basis. */ }
  return result
}

export function embeddedCameraProfile(input, model) {
  return readDngCamera(input,model).embeddedProfile ?? null
}

export function embeddedCameraBasis(input, model) {
  return readDngCamera(input,model).xyzToCamera ?? null
}
