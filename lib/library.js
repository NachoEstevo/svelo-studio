import { isRaster16, decodeRaster16 } from './raster.js'
import { libraryWriter, readRevisions } from './library-write.js'
import { removeUnusedCube } from './library-cubes.js'
import { addShoot as commitShoot, shootOriginals, recoverShoots } from './library-shoot.js'
import { compactHistory,restoreMedia } from './edit-media.js'
import { hasP3Profile } from './p3-input.js'
import { newEdits,rawDetailDefaults,preserveRecovery } from './settings.js'
import { cubes } from '../engine/cube.js'
import { catalog } from '../assets/photos/catalog.js'
import { isRaw, decodeRaw } from './raw.js'
import { readExif } from './exif.js'
import { cameraProfiles, loadProfiles, prepareProfile, stageProfiles } from './local-profiles.js'

const sizes = [1707, 1440, 1575, 1707, 1707, 1708, 1919, 1638]
const samples = () => catalog.map((item, index) => ({
  ...item, id: 'demo-' + (index + 1), demo: true, order: index,
  width: 2560, height: sizes[index], rating: 0, data: null,
}))
const asset = (photo, suffix) => {
  const file=photo.id==='demo-portrait'?'portrait.jpg':(photo.order+1)+suffix
  return new URL('../assets/photos/'+file,import.meta.url).href
}
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')

function connect(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new Error('Another tab is blocking the library upgrade.'))
    }
    request.onupgradeneeded = event => {
      const db = request.result
      db.createObjectStore('cubes', { keyPath: 'id' })
      if (event.oldVersion) return
      const photos = db.createObjectStore('photos', { keyPath: 'id' })
      for (const photo of samples()) photos.add(photo)
      db.createObjectStore('originals')
      db.createObjectStore('thumbs')
      db.createObjectStore('settings')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function metadata(photo) {
  const { thumb, thumbDirty, ...record } = photo
  if(record.data) {
    const packed=compactHistory(record.data)
    if(packed.bitmaps.length||packed.strokes.length)Object.assign(record,packed)
  }
  return record
}

// A cursor can refer to different edits after a history branch. Bind the
// thumbnail to its settings so an interrupted preview write can be repaired.
function thumbnailKey({data}) {
  if(!data?.cursor)return ''
  const step=data.history[data.cursor]
  return step.previewKey || JSON.stringify(step.settings)
}

// Storing File or Blob objects can stall WebKit transactions. Accept older
// records on read and convert new files to bytes before opening a transaction.
async function binary(blob) {
  return { bytes: await blob.arrayBuffer(), type: blob.type }
}

function restore(value) {
  if (value instanceof Blob) return value
  if (value?.bytes) {
    const file=new Blob([value.bytes],{type:value.type})
    // IndexedDB handed us a private clone. The immutable Blob now owns a copy.
    value.bytes.transfer?.(0)
    return file
  }
}

function release(photo) {
  if (photo.thumb?.startsWith('blob:')) URL.revokeObjectURL(photo.thumb)
}

export async function decodePhoto(blob,process,options) {
  if(process===undefined&&!isRaw(blob)&&await isRaster16(blob))process='auto16'
  if (['auto16','rgb16','p3-16'].includes(process)) return decodeRaster16(blob,process,options)
  if (isRaw(blob)) return decodeRaw(blob,process==='scene'?'scene':'srgb',options)
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
  } catch (error) {
    // Chromium can reject decode() for a loaded 24 MP JPEG under pressure.
    // Confirm it still yields pixels before passing it to the renderer.
    if (!image.complete || !image.naturalWidth) throw error
    const probe = await createImageBitmap(image, 0, 0, 1, 1)
    probe.close()
  } finally {
    URL.revokeObjectURL(image.src)
  }
  if(process==='p3')image.p3=true
  if(blob.type==='image/jpeg')image.opaque=true
  return image
}

// Range masks use the original profile as their color reference. Attach
// the same baseline for selection, background work and batch rendering.
export async function loadPhoto(library,photo,options={}) {
  const cached=options.preview?library.takePreview(photo.id,options.active):null
  const image=cached??await decodePhoto(await library.original(photo.id,options.active),photo.data?.process??'legacy',options)
  if (image.scene) {
    const initial = photo.data?.history[0].settings
    image.scene.beforeProfile = initial?.cameraProfile || ''
    image.scene.beforeHueSatMap = !!initial?.hueSatMap
  }
  return image
}

async function preview(file,process,signal) {
  try {
    if(process==='auto'){
      if(isRaw(file))process='scene'
      else if(await isRaster16(file))process='auto16'
      else if(await hasP3Profile(file)){
        const ctx=document.createElement('canvas').getContext('2d',{colorSpace:'display-p3'})
        if(ctx?.getContextAttributes?.().colorSpace==='display-p3')process='p3'
      }
    }
    const image = await decodePhoto(file,process??'legacy',{preview:true,signal})
    signal?.throwIfAborted()
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!width || !height) throw new Error()
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 300 / width, 600 / height)
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    if (!blob) throw new Error()
    return { image, width, height, blob }
  } catch (error) {
    signal?.throwIfAborted()
    if (isRaw(file)||['auto16','rgb16','p3-16'].includes(process)) throw error
    throw new Error('Could not open ' + file.name + '. Try JPEG, PNG or WebP.')
  }
}

export async function openLibrary(onWarning = () => {}, name = 'luma-studio') {
  let db, previewId, previewImage, revisions=[], onStorageChange
  let previewFile,selectedFile,nextFile
  let warned = false
  let saves=0
  const memory = new Map()
  const pending = new Map()
  const retrying = new Map()
  const newSamples = new WeakSet()
  let photos = samples()
  let activeId = null

  function mark(id,state) {
    if (state===pending.get(id)) return
    if (state) pending.set(id,state)
    else pending.delete(id)
    onStorageChange?.()
  }

  function warn(error,guard) {
    if (guard?.initial) return
    if (error?.name==='PhotoConflictError') {
      if (guard?.action==='save') mark(guard.id,'conflict')
      if (guard?.action!=='thumbnail') onWarning('Another tab changed or removed this photo. Your edits stay in this tab.')
      return
    }
    if (warned) return
    warned = true
    const message = error?.name === 'QuotaExceededError'
      ? 'Browser storage is full.'
      : 'Browser storage is unavailable.'
    onWarning(message + ' Unsaved changes will be lost when you close this tab.')
  }

  cubes.clear()
  cameraProfiles.clear()
  try {
    db = await connect(name)
    // Read matching keys and values in one snapshot instead of a transaction per photo.
    const tx = db.transaction(['photos', 'settings', 'cubes', 'thumbs', 'originals'])
    const thumbs = tx.objectStore('thumbs')
    const [records, selected, tables, ids, values, profiles, tokens, linked] = await Promise.all([
      read(tx.objectStore('photos').getAll()), read(tx.objectStore('settings').get('active')),
      read(tx.objectStore('cubes').getAll()), read(thumbs.getAllKeys()), read(thumbs.getAll()),
      read(tx.objectStore('settings').getAll(IDBKeyRange.bound('dcp:', 'dcp:\uffff'))),
      read(readRevisions(tx)), read(shootOriginals(tx)),
    ])
    if (linked.length) await recoverShoots(db,linked,records)
    revisions=tokens
    loadProfiles(profiles)
    const byId = new Map(records.map(photo => [photo.id, photo]))
    for (const photo of records) {
      preserveRecovery(photo.data)
      if(photo.bitmaps){
        restoreMedia(photo.data,photo.bitmaps,photo.strokes)
        delete photo.bitmaps
        delete photo.strokes
      }
      photo.thumbDirty = !photo.demo || !!photo.data?.cursor
    }
    ids.forEach((id, index) => {
      const photo = byId.get(id)
      const value = values[index]
      const blob = restore(value)
      if (!photo || !blob) return
      photo.thumb = URL.createObjectURL(blob)
      // Older thumbnails have no key. Rebuild edited or undone ones once.
      photo.thumbDirty = value.key === undefined ? photo.data?.history.length > 1 : value.key !== thumbnailKey(photo)
    })
    for (const cube of tables) cubes.set(cube.id, cube)
    if (records.length) photos = records.sort((a, b) => a.order - b.order)
    else photos.forEach(photo=>newSamples.add(photo))
    if (byId.has(selected)) activeId = selected
  } catch (error) {
    db?.close()
    db = null
    warn(error)
  }
  for (const photo of photos) {
    if (!photo.demo) continue
    // Use the current sample titles without rewriting stored histories or user files.
    if(photo.id!=='demo-portrait')photo.name = catalog[photo.order]?.name ?? photo.name
    photo.thumb ??= asset(photo, '-small.jpg')
  }

  const write=libraryWriter(db,revisions,warn)

  // A photo kept only in memory, or removed by another tab, cannot be
  // used to reopen a saved composition. Read the key without its history.
  async function hasStoredPhoto(id) {
    if(!db||memory.has(id))return false
    return (await read(db.transaction('photos').objectStore('photos').getKey(id)))===id
  }

  function select(id) {
    // Keep only the selected original as a fallback for a project download
    // if a different tab deletes its library record during an edit.
    selectedFile=nextFile?.id===id?nextFile.blob:id===activeId?selectedFile:null
    nextFile=null
    activeId = id
    if (memory.has(id)) return Promise.resolve(false)
    return write(['settings'], store => store('settings').put(id, 'active'))
  }

  async function addProfile(file, model, expectedId) {
    const entry = await prepareProfile(file,model,expectedId)
    if (db && !await write(['settings'],store => store('settings').put(entry,'dcp:'+entry.id))) {
      throw Error('Could not save the camera profile in this browser.')
    }
    cameraProfiles.set(entry.id,entry.profile)
    return entry.id
  }

  async function prepareEntry(file,project,verified,id,signal) {
    if (isRaw(file) && file.type !== 'image/x-luma-raw') {
      file = new File([file], file.name, {type:'image/x-luma-raw'})
    }
    const [{ image, width, height, blob }, bytes] = await Promise.all([
      preview(file,project?project.data?.process:'auto',signal),
      db && (verified?{bytes:verified,type:file.type}:binary(file).catch(warn)),
    ])
    if (project && (project.source.width !== width || project.source.height !== height)) {
      throw Error('The decoded photo dimensions differ from the saved project.')
    }
    const profiles = project ? await stageProfiles(image.scene,project.data,project.profileFiles) : []
    const [exif, small] = await Promise.all([
      image.rawInfo ?? readExif(bytes?.bytes ?? file), bytes && binary(blob).catch(warn),
    ])
    const photo = {
      id, name: file.name, originalSize: file.size, ...exif, width, height, demo: false,
      rating: project?.rating ?? 0, data: project?.data ?? null, thumbDirty: !!project?.data.cursor,
      order: (photos.at(-1)?.order ?? -1) + 1, thumb: URL.createObjectURL(blob),
    }
    if((image.scene||image.p3||image.raster16)&&!project)photo.data={...newEdits(id),process:image.raster16?image.process:image.scene?'scene':'p3'}
    if (!project && image.scene) Object.assign(photo.data.history[0].settings,rawDetailDefaults)
    if (!project && image.scene?.embeddedProfile && image.scene.whiteBalanceSource === 'camera') {
      const initial = photo.data.history[0].settings
      initial.cameraProfile = 'embedded'
      initial.hueSatMap = !!image.scene.embeddedProfile.hueSatMap
    }
    if(image.scene)photo.thumbDirty=true
    return {file,photo,image,bytes,small,profiles,tables:project?.tables??[]}
  }

  async function add(input, keepPreview = false, project, verified) {
    const id=newId()
    const {file,photo,image,bytes,small,profiles,tables}=await prepareEntry(input,project,verified,id)
    // Project imports are one transaction. Publish the photo, profiles and LUTs only
    // after every write succeeds so an interrupted restore leaves no debris.
    const stores = ['photos','originals','thumbs']
    if (tables.length) stores.push('cubes')
    if (profiles.length) stores.push('settings')
    const saved = small && await write(stores, store => {
      store('photos').add(metadata(photo))
      store('originals').add(bytes, id)
      store('thumbs').add(small, id)
      for (const cube of tables) store('cubes').add(cube)
      for (const entry of profiles) store('settings').put(entry,'dcp:'+entry.id)
    },{id,action:'create',photos:[photo]})
    if (!saved && project && db) {
      release(photo)
      throw Error('Could not save the project. Free browser storage and try again.')
    }
    for (const cube of tables) cubes.set(cube.id, cube)
    for (const {id,profile} of profiles) cameraProfiles.set(id,profile)
    photos.push(photo)
    if (!saved) {
      memory.set(id, file)
      mark(id,'temporary')
    }
    if (keepPreview) {
      previewId = id
      previewImage = image
      previewFile = file
    }
    return photo
  }

  async function addShoot(projects,resolve,options) {
    const firstOrder=(photos.at(-1)?.order??-1)+1
    async function prepare(item,id) {
      const {original,project,bytes}=await resolve(item)
      options?.signal?.throwIfAborted()
      const entry=await prepareEntry(original,project,bytes,id,options?.signal)
      // Release preview surfaces before decoding the next selected photo.
      const {image,...record}=entry
      if (image.raster16) image.raw16.buffer.transfer?.(0)
      if (image instanceof HTMLCanvasElement) image.width=0
      return record
    }
    const result=await commitShoot({db,write,metadata,release,prepare,projects,firstOrder},options)
    for (const cube of result.tables) cubes.set(cube.id,cube)
    for (const {id,profile} of result.profiles.values()) cameraProfiles.set(id,profile)
    photos.push(...result.photos)
    return result.photos
  }

  // Opt-in sample. Existing libraries and their photo order stay untouched
  // until a user chooses to try it.
  function portraitSample() {
    const id='demo-portrait'
    const existing=photos.find(photo=>photo.id===id)
    if(existing)return existing
    const photo={id,demo:true,name:'Portrait.jpg',author:'Kateryna Hliznitsova',
      width:1600,height:2131,order:(photos.at(-1)?.order??-1)+1,rating:0,data:null}
    photo.thumb=asset(photo,'.jpg')
    newSamples.add(photo)
    photos.push(photo)
    return photo
  }

  function takePreview(id,active=false) {
    if (id !== previewId) return
    const image = previewImage
    if (active) nextFile={id,blob:previewFile}
    previewImage = previewId = previewFile = undefined
    return image
  }

  // Several edits can be queued before the first transaction finishes.
  // The initial history is generated on opening and can be recreated.
  async function save(photo,{initial=false}={}) {
    const {id}=photo
    if (!initial&&++saves===1) onStorageChange?.()
    try {
      if (retrying.has(id)) await retrying.get(id).catch(()=>false)
      if (!photos.includes(photo)||memory.has(id)||pending.get(id)==='conflict') return false
      const saved=await write(['photos'],store=>store('photos').put(metadata(photo)),
        {id,action:'save',initial,allowMissing:newSamples.has(photo),photos:[photo]})
      if (!photos.includes(photo)) return false
      if (saved) newSamples.delete(photo)
      if (!initial&&pending.get(id)!=='conflict') mark(id,saved?undefined:'unsaved')
      return saved
    } finally {
      if (!initial&&--saves===0) onStorageChange?.()
    }
  }

  async function retry(photo) {
    const {id}=photo
    if (!db||!pending.has(id)||!photos.includes(photo)) return false
    if (!memory.has(id)) return save(photo)
    if (retrying.has(id)) return retrying.get(id)
    const request=retryOriginal(photo).finally(()=>retrying.delete(id))
    retrying.set(id,request)
    return request
  }

  async function retryOriginal(photo) {
    const {id}=photo
    const file=memory.get(id),url=photo.thumb,key=thumbnailKey(photo)
    const [bytes,small]=await Promise.all([binary(file),fetch(url).then(r=>r.blob()).then(binary)])
    if (!photos.includes(photo)||memory.get(id)!==file) return false
    small.key=photo.thumbDirty||url!==photo.thumb?'stale':key
    const saved=await write(['photos','originals','thumbs'],store=>{
      store('photos').add(metadata(photo))
      store('originals').add(bytes,id)
      store('thumbs').add(small,id)
      if (id===activeId) store('settings').put(id,'active')
    },{id,action:'create',photos:[photo]})
    if (saved) {
      memory.delete(id)
      mark(id)
    }
    return saved
  }

  async function updateThumb(photo, blob) {
    if (!photos.includes(photo) || !blob) return false
    const url = URL.createObjectURL(blob)
    const key = thumbnailKey(photo)
    release(photo)
    photo.thumb = url
    photo.thumbDirty = false
    if (!db || memory.has(photo.id)) return false
    const record = await binary(blob).catch(warn)
    // A newer edit or removal can win while the Blob is being read.
    if (!record || photo.thumb !== url || !photos.includes(photo) || key !== thumbnailKey(photo)) return false
    record.key = key
    return write(['thumbs'], store => store('thumbs').put(record, photo.id),{id:photo.id,action:'thumbnail'})
  }

  async function original(id,active=false) {
    const photo = photos.find(p => p.id === id)
    if (photo?.demo) {
      const response = await fetch(asset(photo, '.jpg'))
      if (response.ok) return response.blob()
    } else if (photo) {
      const file = memory.get(id) ?? await read(db.transaction('originals').objectStore('originals').get(photo.originalId??id))
      let blob = restore(file)??(id===activeId?selectedFile:null)
      if (blob&&photo.originalType!==undefined&&photo.originalType!==blob.type) blob=blob.slice(0,blob.size,photo.originalType)
      if (active&&blob) nextFile={id,blob}
      if (blob) return blob
    }
    throw new Error('The original photo could not be found.')
  }

  // A local recovery point keeps its own LUTs and reuses the stored original.
  // Updating it is a single put, preserving the previous copy on failure.
  async function recovery(id, sidecar) {
    if (!db || memory.has(id)) throw Error('Download a project to back up this temporary photo.')
    const key = 'recovery-' + id
    if (sidecar) {
      const value = { ...await binary(sidecar), date:Date.now() }
      if (!photos.some(p=>p.id===id)) throw Error('This photo is no longer in the library.')
      if (!await write(['settings'],store=>store('settings').put(value,key),{id,action:'recovery'})) {
        throw Error('Could not save the recovery point. Download a project instead.')
      }
      return {date:value.date, blob:sidecar}
    }
    const saved = await read(db.transaction('settings').objectStore('settings').get(key))
    if (saved) return {date:saved.date, blob:restore(saved)}
  }

  async function remove(id) {
    if (retrying.has(id)) await retrying.get(id).catch(()=>false)
    const index = photos.findIndex(p => p.id === id)
    if (index < 0) return false
    const photo=photos[index]
    const restoreSamples=photos.length===1
    const fresh=restoreSamples?samples():[]
    const next=(photos[index+1]??photos[index-1]??fresh[0]).id
    const selected=activeId===id?next:activeId
    if (db&&!memory.has(id)&&!newSamples.has(photo)) {
      const saved=await write(['photos','originals','thumbs','settings'],store=>{
        store('photos').delete(id)
        for (const p of fresh) store('photos').add(metadata(p))
        if (!photo.originalId) store('originals').delete(id)
        store('thumbs').delete(id)
        store('settings').delete('recovery-'+id)
        store('settings').put(selected,'active')
      },{id,action:'remove',shared:photo.originalId})
      if (!saved) return false
    }
    // Keep pixels, active selection and recovery available on rollback.
    const current=photos.indexOf(photo)
    if (current<0) return false
    release(photos.splice(current,1)[0])
    takePreview(id)
    memory.delete(id)
    for (const p of fresh) {
      p.thumb=asset(p,'-small.jpg')
      if (!db||newSamples.has(photo)||pending.get(id)==='temporary') newSamples.add(p)
      photos.push(p)
    }
    if (activeId===id) {
      activeId=next
      selectedFile=null
    }
    mark(id)
    return true
  }

  const pendingNames = new Set()
  const key = name => name.trim().normalize().toLowerCase()

  async function saveCube(id, name, cube, rename) {
    let title = name.trim()
    if (!title) throw Error('Enter a LUT name.')
    const taken = new Set(pendingNames)
    for (const entry of cubes.values()) if (entry.id !== id) taken.add(key(entry.name))
    for (let i = 2; taken.has(key(title)); i++) {
      if (rename) throw Error('A LUT with this name already exists.')
      title = name.trim() + ' (' + i + ')'
    }
    const entry = { ...cube, name: title, id }
    pendingNames.add(key(title))
    try {
      if (db && !await write(['cubes'], store => store('cubes').put(entry))) {
        throw Error('Could not save the LUT in this browser.')
      }
      cubes.set(id, entry)
      return entry
    } finally {
      pendingNames.delete(key(title))
    }
  }

  async function storeCube(name, cube) {
    return (await saveCube(newId(), name, cube, false)).id
  }

  async function renameCube(id, name) {
    if (!cubes.has(id)) throw Error('This LUT is no longer available.')
    return (await saveCube(id, name, cubes.get(id), true)).name
  }

  async function archiveCube(id, archived) {
    const cube = cubes.get(id)
    if (!cube) throw Error('This LUT is no longer available.')
    await saveCube(id, cube.name, { ...cube, archived }, true)
  }

  async function removeCube(id) {
    const cube=cubes.get(id)
    if (!cube) throw Error('This LUT is no longer available.')
    const archived=db&&await removeUnusedCube(db,cube)
    if (archived) {
      cubes.set(id,archived)
      return false
    }
    return cubes.delete(id)
  }

  function dispose() {
    photos.forEach(release)
    previewImage = previewFile = selectedFile = nextFile = undefined
    memory.clear()
    pending.clear()
    onStorageChange=undefined
    db?.close()
  }

  return {
    photos, get persistent() { return !!db && !pending.size }, get activeId() { return activeId }, select, add, save, updateThumb, original, remove,
    status:photo=>pending.get(photo.id), get canRetry(){return !!db}, get unsaved(){return pending.size}, retry, hasStoredPhoto,
    get saving(){return saves>0}, set onStorageChange(handler){onStorageChange=handler},
    portraitSample, takePreview, recovery, addProfile, addShoot, storeCube, renameCube, archiveCube, removeCube, dispose,
  }
}
