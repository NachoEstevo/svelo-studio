import {fingerprintBlob} from './fingerprint.js'
import {readProfileBytes} from './camera-profile.js'
import {prepareProject,projectTables} from './project.js'

export function shootLinks() {
  return {originals:new Map(),profiles:new Map()}
}

const fold=name=>name.trim().normalize().toLowerCase()

function match(shoot,links,hash,value) {
  if (shoot.sources.has(hash)&&!links.originals.has(hash)) links.originals.set(hash,value)
}

// A filename is only a hint. Remember a local ID so previewing a 100-file
// shoot need not hold 100 original Blobs. Restore verifies the bytes again.
export async function matchLibrary(shoot,links,library,{signal,onProgress}={}) {
  const names=new Set(),sizes=new Set()
  for (const {names:aliases,size} of shoot.sources.values()) {
    sizes.add(size)
    for (const name of aliases) names.add(fold(name))
  }
  const candidates=library.photos.filter(p=>names.has(fold(p.name)))
  for (const [i,photo] of candidates.entries()) {
    signal?.throwIfAborted()
    if (links.originals.size===shoot.sources.size) break
    try {
      const blob=await library.original(photo.id)
      if (sizes.has(blob.size)) match(shoot,links,await fingerprintBlob(blob),{id:photo.id})
    } catch { /* An unreadable local copy can still be linked manually. */ }
    onProgress?.(i+1,candidates.length)
  }
  signal?.throwIfAborted()
}

export async function matchFiles(shoot,links,files,{signal,onProgress}={}) {
  const sizes=new Set()
  for (const [hash,source] of shoot.sources) if (!links.originals.has(hash)) sizes.add(source.size)
  const candidates=Array.from(files).filter(file=>sizes.has(file.size)||
    (shoot.profiles.size>links.profiles.size&&/\.dcp$/i.test(file.name)))
  let unreadable=0
  for (const [i,file] of candidates.entries()) {
    signal?.throwIfAborted()
    if (links.originals.size===shoot.sources.size&&links.profiles.size===shoot.profiles.size) break
    const dcp=/\.dcp$/i.test(file.name)&&shoot.profiles.size>links.profiles.size
    if (!dcp&&!sizes.has(file.size)) continue
    try {
      const hash=await fingerprintBlob(file,dcp?readProfileBytes:undefined)
      if (dcp&&shoot.profiles.has(hash)) links.profiles.set(hash,file)
      match(shoot,links,hash,{file})
    } catch { unreadable++ }
    onProgress?.(i+1,candidates.length)
  }
  signal?.throwIfAborted()
  return unreadable
}

export async function restoreShoot(library,shoot,links,options={}) {
  options.signal?.throwIfAborted()
  for (const hash of shoot.sources.keys()) {
    if (!links.originals.has(hash)) throw Error('Link every original before opening this shoot.')
  }
  for (const [id,name] of shoot.profiles) {
    if (!links.profiles.has(id)) throw Error('Link every required camera profile before opening this shoot.')
    options.signal?.throwIfAborted()
    const hash=await fingerprintBlob(links.profiles.get(id),readProfileBytes).catch(()=>null)
    if (hash!==id) {
      links.profiles.delete(id)
      throw Error('Relink the original camera profile '+name+'.')
    }
  }
  const tables=projectTables()
  async function prepare(project) {
    const {source}=project
    const link=links.originals.get(source.hash)
    try {
      const file=link.file??await library.original(link.id)
      return await prepareProject(project,file,links.profiles,tables)
    } catch (error) {
      links.originals.delete(source.hash)
      throw Error(source.name+' · '+error.message)
    }
  }
  return library.addShoot(shoot.projects,prepare,options)
}
