import {cameraMatches,parseCameraProfile,readProfileBytes,validateCameraProfile} from './camera-profile.js'
import {fingerprint} from './fingerprint.js'

// Only user-selected DCPs live here. Embedded profiles belong to one original.
export const cameraProfiles = new Map()

export function loadProfiles(records) {
  for (const record of records) {
    const {id,profile} = record ?? {}
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) continue
    // A malformed local entry should only require relinking that DCP.
    try { cameraProfiles.set(id,validateCameraProfile(profile)) }
    catch { /* Leave the entry unavailable. */ }
  }
}

export function activeProfile(scene,settings) {
  const id = settings?.cameraProfile
  if (!id || scene?.whiteBalanceSource !== 'camera') return null
  const embedded = scene.embeddedProfile
  const profile = id === 'embedded' ? embedded : cameraProfiles.get(id)
  if (!cameraMatches(profile,scene.model)) return null
  const sensor = scene.sensorCalibration ?? embedded
  if (profile === embedded || !sensor?.analogBalance && !sensor?.calibrationMatrices) return profile
  // Analog gain is already in the source pixels. Per-body corrections also
  // depend on the selected profile's calibration signature.
  const result = {...profile}
  if (sensor.analogBalance) result.analogBalance = sensor.analogBalance
  if (profile.calibrationSignature === sensor.calibrationSignature && sensor.calibrationMatrices) {
    result.calibrationMatrices = sensor.calibrationMatrices
    if (sensor.temperatures) result.calibrationTemperatures = sensor.temperatures
  }
  return result
}

export async function prepareProfile(file,model,expectedId) {
  if (!model) throw Error('Open a supported color RAW before loading a camera profile.')
  const bytes = await readProfileBytes(file)
  const id = await fingerprint(bytes)
  if (expectedId !== undefined && id !== expectedId) throw Error('Choose the exact DCP used in this project.')
  return {id,profile:parseCameraProfile(bytes,model)}
}

export function profileIds(data,includeEmbedded=false) {
  const ids = data.history.map(step => step.settings.cameraProfile)
  return new Set(ids.filter(id => id && (includeEmbedded || id !== 'embedded')))
}

// Validate every revision, including redo. Stage new profiles without changing
// IndexedDB or the live registry until the entire project transaction succeeds.
export async function stageProfiles(scene,data,files) {
  const staged = []
  for (const id of profileIds(data,true)) {
    if (data.process !== 'scene' || scene?.whiteBalanceSource !== 'camera') {
      throw Error('This project needs a color RAW with camera white balance.')
    }
    if (id === 'embedded' || cameraProfiles.has(id)) {
      if (!activeProfile(scene,{cameraProfile:id})) throw Error('The camera profile does not match this RAW.')
      continue
    }
    const file = files?.get(id)
    if (!file) throw Error('Relink the missing DCP before opening this project.')
    staged.push(await prepareProfile(file,scene.model,id))
  }
  return staged
}
