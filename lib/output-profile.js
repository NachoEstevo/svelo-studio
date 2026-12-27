import {compressedP3} from '../assets/profiles/p3.js'
import {srgb} from '../assets/profiles/srgb.js'
import {inflate} from './raster-core.js'

export async function outputProfile(space) {
  if (!['srgb','display-p3'].includes(space)) throw Error('Unsupported output color space.')
  if (space==='srgb') return srgb
  const bytes=new Uint8Array(480)
  let offset=0
  await inflate([compressedP3],bytes.length,part=>{bytes.set(part,offset);offset+=part.length})
  if (offset!==bytes.length) throw Error('Invalid Display P3 output profile.')
  return bytes
}
