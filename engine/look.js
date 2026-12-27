import {mapWorkspace} from './hue-sat.js'
import {maxProfileKnots} from '../lib/profile-look.js'

export const PROFILE_SAMPLES = 16384

// A look table is independent of the illuminant. Reuse the tone response
// through white balance and slider changes, including edits to Svelo curves.
export function profileWorkspace(wasm,allocate,scratch,scratchBytes) {
  const prepare = mapWorkspace(wasm,allocate)
  let basis,matrices,table,loaded,response
  function tone(points) {
    if (points === loaded) return response
    if (!table) table = allocate(PROFILE_SAMPLES*4)
    // Each knot requires two floats and two doubles of spline workspace.
    // Reuse the 33³ output buffer after copying the scene plan.
    if (!(points instanceof Float32Array) || points.length > 2*maxProfileKnots || points.length < 4 ||
      points.length%2 || points.byteLength + 8*points.length > scratchBytes) {
      throw Error('Invalid profile curve size.')
    }
    new Float32Array(wasm.memory.buffer,scratch,points.length).set(points)
    wasm.profile_tone(scratch,points.length,scratch+points.byteLength,points.length,table,PROFILE_SAMPLES)
    response = new Float32Array(wasm.memory.buffer,table,PROFILE_SAMPLES).slice()
    loaded = points
    return response
  }

  function plan(settings,transform) {
    const look = settings.profileLook && transform?.lookTable
    const points = settings.profileTone && transform?.toneCurve
    if (!look && !points) return null
    if (!basis) {
      basis = allocate(18*4)
      wasm.profile_basis(basis,18)
      const m = new Float32Array(wasm.memory.buffer,basis,18).slice()
      matrices = {toProPhoto:m.subarray(0,9),fromProPhoto:m.subarray(9)}
    }
    return {...matrices,look:look||null,curve:points ? tone(points) : null}
  }

  function sample(rgb,settings,transform) {
    const active = plan(settings,transform)
    if (!active) return new Float32Array(rgb)
    const map = prepare(active.look)
    wasm.profile_sample(basis,18,map?.ptr??0,map?.length??0,active.curve?table:0,active.curve?.length??0,...rgb,scratch,3)
    return new Float32Array(wasm.memory.buffer,scratch,3).slice()
  }
  return {plan,sample}
}
