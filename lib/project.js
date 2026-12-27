import { cubes } from '../engine/cube.js'
import { defaults, newEdits } from './settings.js'
import { validateHistory } from './project-settings.js'
import { cameraProfiles, profileIds, requireProfileMap } from './local-profiles.js'
import { digest, fingerprint } from './fingerprint.js'

// Length-prefixed manifest, raw Float32 tables, then the optional original.
// Hashes detect incomplete saves and prevent pairing edits with the wrong file.
const magic = 'LUMA0001'
const renderer = 9
const headerLength = 44
const maxManifest = 64 * 1024 * 1024
const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', {fatal:true})
const key = name => name.normalize().trim().toLowerCase()

function check(ok, message = 'This project is incomplete or damaged.') {
  if (!ok) throw Error(message)
}

function validateSource(source) {
  const {name, size, type, hash, width, height} = source
  check(typeof name === 'string' && name.length > 0 && name.length <= 1024 && !/[\0/]/.test(name))
  check(Number.isSafeInteger(size) && size > 0 && typeof type === 'string' && type.length <= 100)
  check(/^[a-f0-9]{64}$/.test(hash))
  check([width,height].every(n => Number.isSafeInteger(n) && n > 0))
}

function validateTable(table) {
  const {name,id,size,min,max} = table
  check(typeof id === 'string' && id.length && id.length <= 128)
  check(typeof name === 'string' && name.trim().length && name.length <= 1024)
  check(Number.isInteger(size) && size >= 2 && size <= 65)
  check([min,max].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)))
  check(min.every((x,i) => Number.isFinite(Math.fround(max[i]-x)) && Math.fround(x)<Math.fround(max[i])))
}

function tableIds(data) {
  return new Set(data.history.map(step => step.settings.lutId).filter(Boolean))
}

export async function packProject(photo, original, sidecar = false) {
  const data = structuredClone(photo.data || newEdits(photo.id))
  const {name,width,height,rating} = photo
  const tables = [], blocks = []
  const source = {name,width,height,size:original.size,type:original.type,hash:await fingerprint(await original.arrayBuffer())}
  validateSource(source)
  validateHistory(data)
  // DCPs stay local. A project carries only content hashes and display names.
  const profiles = Array.from(profileIds(data),id => {
    const entry = cameraProfiles.get(id)
    check(entry, 'A DCP from this photo’s history is missing. Relink it before saving a project.')
    requireProfileMap(data,id,entry)
    return {id,name:entry.name}
  })
  for (const id of tableIds(data)) {
    const entry = cubes.get(id)
    check(entry, 'A LUT from this photo’s history is missing. Restore it before saving a project.')
    const {data:values, ...info} = entry
    validateTable(info)
    check(values.length === entry.size ** 3 * 3 && values.every(Number.isFinite))
    tables.push({...info, hash:await fingerprint(values)})
    blocks.push(values)
  }
  // The same sky or subject matte can occur in all 81 revisions.
  const bitmaps = new Map()
  for (const {settings} of data.history) {
    for (const mask of settings.masks || []) {
      if (!mask.bitmap) continue
      if (!bitmaps.has(mask.bitmap)) bitmaps.set(mask.bitmap, bitmaps.size)
      mask.bitmap = bitmaps.get(mask.bitmap)
    }
  }
  const manifest = utf8.encode(JSON.stringify({
    renderer, sidecar, source, rating, data, tables, profiles, bitmaps:[...bitmaps.keys()],
  }))
  check(manifest.length <= maxManifest, 'Edit history exceeds 64 MiB.')
  const header = new Uint8Array(headerLength)
  header.set(utf8.encode(magic))
  new DataView(header.buffer).setUint32(8,manifest.length,true)
  header.set(await digest(manifest),12)
  return new Blob([header,manifest,...blocks,sidecar ? '' : original], {type:'application/octet-stream'})
}

export async function readProject(file) {
  check(file.size >= headerLength)
  const header = new Uint8Array(await file.slice(0,headerLength).arrayBuffer())
  check(decoder.decode(header.subarray(0,8)) === magic,'Choose a Svelo project or sidecar saved with this version.')
  const length = new DataView(header.buffer).getUint32(8,true)
  let offset = headerLength + length
  check(length <= maxManifest && offset <= file.size)
  const bytes = await file.slice(headerLength,offset).arrayBuffer()
  check((await digest(bytes)).every((v,i) => v === header[12+i]))
  const {renderer:version,sidecar,source,rating,data,tables,profiles=[],bitmaps=[]} = JSON.parse(decoder.decode(bytes))
  check((version===1 && !data?.process) || (Number.isInteger(version) && version>=2 && version<=renderer),
    'This project requires a different Svelo renderer version.')
  check(typeof sidecar === 'boolean' && Number.isInteger(rating) && rating >= 0 && rating <= 5)
  validateSource(source)
  check(Array.isArray(bitmaps) && Array.isArray(data?.history))
  for (const step of data.history) {
    const masks = step?.settings?.masks ?? []
    check(Array.isArray(masks))
    for (const mask of masks) {
      if (Number.isInteger(mask?.bitmap)) {
        check(typeof bitmaps[mask.bitmap] === 'string')
        mask.bitmap = bitmaps[mask.bitmap]
      }
    }
  }
  validateHistory(data)
  if (version < 3) check(!data.history.some(step => step.settings.cameraProfile))
  if (version < 4) check(!data.history.some(step => step.settings.hueSatMap))
  if (version < 5) check(!data.history.some(step => step.settings.rawDetail))
  if (version < 6) check(!data.history.some(step => step.settings.noiseScale || step.settings.protectSkin))
  if (version < 7) check(!data.history.some(step => step.settings.skinRefine))
  if (version < 8) check(!data.history.some(({settings:s}) => s.points?.some(p => p.recoverTexture)))
  if (version < 9) check(!data.history.some(({settings:s}) => s.profileLook || s.profileTone || s.profileExposure))
  const required = profileIds(data)
  check(Array.isArray(profiles) && profiles.length === required.size)
  for (const entry of profiles) {
    check(entry && Object.keys(entry).length === 2 && required.delete(entry.id))
    check(typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 256)
  }
  const needed = tableIds(data)
  check(Array.isArray(tables) && tables.length === needed.size)
  for (const table of tables) {
    validateTable(table)
    check(needed.delete(table.id))
    const end = offset + table.size ** 3 * 12
    check(end <= file.size)
    const values = new Float32Array(await file.slice(offset,end).arrayBuffer())
    check(values.every(Number.isFinite) && await fingerprint(values) === table.hash)
    table.data = values
    offset = end
  }
  check(offset + (sidecar ? 0 : source.size) === file.size)
  const original = sidecar ? null : file.slice(offset,file.size,source.type)
  return {source,original,rating,data,tables,profiles}
}

export async function restoreProject(library, project, file = project.original, profileFiles) {
  const {source,rating,tables} = project
  check(file && source.size === file.size && source.hash === await fingerprint(await file.arrayBuffer()),
    project.original ? 'The embedded photo is damaged.' : 'Choose the exact original file for this sidecar.')
  const data = structuredClone(project.data)
  const names = new Set(Array.from(cubes.values(), cube => key(cube.name)))
  const imported = []
  for (const table of tables) {
    const existing = cubes.get(table.id)
    if (existing && existing.size === table.size && String(existing.min) === String(table.min)
      && String(existing.max) === String(table.max) && await fingerprint(existing.data) === table.hash) continue
    const id = crypto.randomUUID()
    let name = table.name
    for (let n=2; names.has(key(name)); n++) name = table.name+' ('+n+')'
    names.add(key(name))
    const {min,max,size,custom,archived} = table
    imported.push({id,name,min,max,size,custom:!!custom,archived:!!archived,data:table.data})
    for (const step of data.history) if (step.settings.lutId === table.id) step.settings.lutId = id
  }
  // Keep earlier projects usable as new optional controls become available.
  for (const step of data.history) step.settings = {...defaults(), ...step.settings}
  const original = new File([file],source.name,{type:source.type})
  return library.add(original,true,{source,rating,data,tables:imported,profileFiles})
}
