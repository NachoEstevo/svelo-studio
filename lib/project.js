import { compactHistory, restoreMedia, cloneEdits } from './edit-media.js'
import { cubes } from '../engine/cube.js'
import { defaults, newEdits, preserveRecovery } from './settings.js'
import { validateHistory } from './project-settings.js'
import { cameraProfiles, profileIds, requireProfileMap } from './local-profiles.js'
import { digest, fingerprint, fingerprintBlob } from './fingerprint.js'

// Length-prefixed manifest, raw Float32 tables, then the optional original.
// Hashes detect incomplete saves and prevent pairing edits with the wrong file.
const magic = 'LUMA0001'
const renderer = 22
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
  check(table.space===undefined||table.space==='srgb'||table.space==='display-p3')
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
  const data = cloneEdits(photo.data || newEdits(photo.id))
  const {name,width,height,rating} = photo
  const tables = [], blocks = []
  const source = {name,width,height,size:original.size,type:original.type,hash:await fingerprintBlob(original)}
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
  const compact = compactHistory(data)
  const manifest = utf8.encode(JSON.stringify({
    renderer, sidecar, source, rating, ...compact, tables, profiles,
  }))
  check(manifest.length <= maxManifest, 'Edit history exceeds 64 MiB.')
  const header = new Uint8Array(headerLength)
  header.set(utf8.encode(magic))
  new DataView(header.buffer).setUint32(8,manifest.length,true)
  header.set(await digest(manifest),12)
  return new Blob([header,manifest,...blocks,sidecar ? '' : original], {type:'application/octet-stream'})
}

export function readProject(file) {
  return parseProject(file)
}

// Each shoot has a private cache keyed by the actual immutable Blob. A
// repeated digest in the manifest alone can never skip a block verification.
export function indexedSidecarReader() {
  const verified=new WeakMap()
  return ([prefix,...blocks])=>parseProject(prefix,blocks,verified)
}

async function parseProject(file,blocks,verified) {
  check(file.size >= headerLength)
  const header = new Uint8Array(await file.slice(0,headerLength).arrayBuffer())
  check(decoder.decode(header.subarray(0,8)) === magic,'Choose a Svelo project or sidecar saved with this version.')
  const length = new DataView(header.buffer).getUint32(8,true)
  let offset = headerLength + length
  check(length <= maxManifest && offset <= file.size)
  const bytes = await file.slice(headerLength,offset).arrayBuffer()
  check((await digest(bytes)).every((v,i) => v === header[12+i]))
  const {renderer:version,sidecar,source,rating,data,tables,profiles=[],bitmaps=[],strokes=[]} = JSON.parse(decoder.decode(bytes))
  check((version===1 && !data?.process) || (Number.isInteger(version) && version>=2 && version<=renderer),
    'This project requires a different Svelo renderer version.')
  check(typeof sidecar === 'boolean' && Number.isInteger(rating) && rating >= 0 && rating <= 5)
  validateSource(source)
  check(Array.isArray(bitmaps) && Array.isArray(data?.history))
  check(Array.isArray(strokes) && (version>=10 || !strokes.length))
  restoreMedia(data,bitmaps,strokes)
  validateHistory(data)
  if (version < 3) check(!data.history.some(step => step.settings.cameraProfile))
  if (version < 4) check(!data.history.some(step => step.settings.hueSatMap))
  if (version < 5) check(!data.history.some(step => step.settings.rawDetail))
  if (version < 6) check(!data.history.some(step => step.settings.noiseScale || step.settings.protectSkin))
  if (version < 7) check(!data.history.some(step => step.settings.skinRefine))
  if (version < 8) check(!data.history.some(({settings:s}) => s.points?.some(p => p.recoverTexture)))
  if (version < 9) check(!data.history.some(({settings:s}) => s.profileLook || s.profileTone || s.profileExposure))
  if (version < 10) check(!['rgb16','p3-16'].includes(data.process))
  if (version < 11) check(!data.history.some(({settings:s}) => s.heals?.some(h=>h.path)))
  if (version < 12) check(!data.history.some(step=>step.settings.sky))
  if (version < 13) preserveRecovery(data)
  if (version < 15) check(!data.history.some(step=>step.settings.signalDetail))
  if (version < 16) check(!data.history.some(({settings:s})=>s.masks?.some(m=>
    m.links?.length||m.highlights||m.tint||(m.density??100)!==100)))
  if (version < 17) check(!data.history.some(({settings:s})=>s.masks?.some(m=>
    m.strokes?.some(stroke=>stroke.size<1))))
  if (version < 18) check(!data.history.some(step=>step.settings.heals?.some(h=>h.wireDetail)))
  if (version < 19) check(!data.history.some(step=>step.settings.masks?.some(m=>m.anchor!==undefined)))
  if (version < 20) check(!data.history.some(step=>step.settings.heals?.some(h=>h.wireSignal!==undefined)))
  if (version < 21) check(!data.history.some(step=>step.settings.aiDenoise))
  if (version < 22) check(!data.history.some(step=>step.settings.heals?.some(h=>h.wireSignal?.length===4)))
  const required = profileIds(data)
  check(Array.isArray(profiles) && profiles.length === required.size)
  for (const entry of profiles) {
    check(entry && Object.keys(entry).length === 2 && required.delete(entry.id))
    check(typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 256)
  }
  const needed = tableIds(data)
  check(Array.isArray(tables) && tables.length === needed.size)
  if (blocks) check(sidecar&&tables.length===blocks.length)
  for (const [index,table] of tables.entries()) {
    validateTable(table)
    check(version>=14 || table.space===undefined)
    check(needed.delete(table.id))
    const size=table.size**3*12
    const block=blocks?blocks[index]:file.slice(offset,offset+size)
    check(block.size===size)
    const prior=verified?.get(block)
    if (prior) {
      check(prior.hash===table.hash)
      table.data=prior.data
    } else {
      const values=new Float32Array(await block.arrayBuffer())
      check(values.every(Number.isFinite)&&await fingerprint(values)===table.hash)
      table.data=values
      verified?.set(block,{hash:table.hash,data:values})
    }
    if (!blocks) offset+=size
  }
  check(offset + (sidecar ? 0 : source.size) === file.size)
  const original = sidecar ? null : file.slice(offset,file.size,source.type)
  return {source,original,rating,data,tables,profiles}
}

// Resolve a shoot against one private catalog. A repeated table across
// several histories is published once. Equal samples in different RGB
// spaces or domains remain distinct LUTs, including legacy untagged ones.
export function projectTables() {
  const byName=new Map(Array.from(cubes.values(),cube=>[key(cube.name),cube]))
  const seen=new Map(), hashes=new WeakMap()
  return async (table,imported)=>{
    const {min,max,size,custom,archived,space,hash}=table
    const signature=JSON.stringify([table.id,size,min,max,space,hash])
    if (seen.has(signature)) return seen.get(signature)
    async function matches(entry) {
      if (!entry||entry.size!==size||entry.space!==space||
          String(entry.min)!==String(min)||String(entry.max)!==String(max)) return false
      if (!hashes.has(entry)) hashes.set(entry,await fingerprint(entry.data))
      if (hashes.get(entry)!==hash) return false
      seen.set(signature,entry.id)
      return true
    }
    if (await matches(cubes.get(table.id))) return table.id
    let name=table.name
    for (let n=2;byName.has(key(name));n++) {
      // An earlier import may already have resolved this name collision.
      const candidate=byName.get(key(name))
      if (await matches(candidate)) return candidate.id
      const suffix=' ('+n+')'
      name=table.name.slice(0,1024-suffix.length)+suffix
    }
    const id=crypto.randomUUID()
    const entry={id,name,min,max,size,space,custom:!!custom,archived:!!archived,data:table.data}
    imported.push(entry)
    seen.set(signature,id)
    byName.set(key(name),entry)
    hashes.set(entry,hash)
    return id
  }
}

export async function prepareProject(project,file,profileFiles,resolveTable=projectTables()) {
  const {source,rating,tables}=project
  const bytes=file&&source.size===file.size?await file.arrayBuffer():null
  check(bytes&&bytes.byteLength===source.size&&source.hash===await fingerprint(bytes),
    project.original?'The embedded photo is damaged.':'Choose the exact original file for this sidecar.')
  const data=cloneEdits(project.data)
  const imported=[],aliases=new Map()
  for (const table of tables) aliases.set(table.id,await resolveTable(table,imported))
  // Keep earlier projects usable as new optional controls become available.
  for (const step of data.history) {
    const settings=step.settings={...defaults(),...step.settings}
    if (settings.lutId) settings.lutId=aliases.get(settings.lutId)
  }
  const original=new File([file],source.name,{type:source.type})
  return {original,bytes,project:{source,rating,data,tables:imported,profileFiles}}
}

export async function restoreProject(library, project, file = project.original, profileFiles) {
  const prepared=await prepareProject(project,file,profileFiles)
  return library.add(prepared.original,true,prepared.project,prepared.bytes)
}
