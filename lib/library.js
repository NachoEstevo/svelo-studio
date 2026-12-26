import { cubes } from '../engine/cube.js'
import { catalog } from '../assets/photos/catalog.js'
import { readExif } from './exif.js'

const sizes = [1707, 1440, 1575, 1707, 1707, 1708, 1919, 1638]
const samples = () => catalog.map((item, index) => ({
  ...item, id: 'demo-' + (index + 1), demo: true, order: index,
  width: 2560, height: sizes[index], rating: 0, data: null,
}))
const asset = (photo, suffix) => new URL('../assets/photos/' + (photo.order + 1) + suffix, import.meta.url).href

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('luma-studio', 2)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Biblioteca bloqueada'))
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

function get(db, store, key) {
  return new Promise((resolve, reject) => {
    const table = db.transaction(store).objectStore(store)
    const request = key === undefined ? table.getAll() : table.get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function metadata(photo) {
  // Object URLs are only valid in this document. Store the small Blob separately.
  const { thumb, ...record } = photo
  return record
}

// WebKit can leave IndexedDB transactions pending when they contain a File
// or Blob. Read bytes before opening the transaction so it can finish promptly.
async function binary(blob) {
  return { bytes: await blob.arrayBuffer(), type: blob.type }
}

function restore(value) {
  return value instanceof Blob ? value : new Blob([value.bytes], { type: value.type })
}

function release(photo) {
  if (photo.thumb?.startsWith('blob:')) URL.revokeObjectURL(photo.thumb)
}

async function preview(file) {
  const image = new Image()
  image.src = URL.createObjectURL(file)
  try {
    await image.decode()
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!width || !height) throw new Error()
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(width, 300, Math.max(1, Math.round(600 * width / height)))
    canvas.height = Math.max(1, Math.round(height * canvas.width / width))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    if (!blob) throw new Error()
    return { width, height, blob }
  } catch {
    throw new Error('El navegador no pudo abrir ' + file.name + '. Probá con JPEG, PNG o WebP.')
  } finally {
    URL.revokeObjectURL(image.src)
  }
}

export async function openLibrary(onWarning = () => {}) {
  let db
  let warned = false
  const memory = new Map()
  let photos = samples()
  let activeId = null

  function warn(error) {
    if (warned) return
    warned = true
    const message = error?.name === 'QuotaExceededError'
      ? 'No queda espacio en el navegador.'
      : 'No se pudo guardar la biblioteca en el navegador.'
    onWarning(message + ' Los cambios sin guardar se perderán al cerrar esta pestaña.')
  }

  try {
    db = await connect()
    const [records, selected, tables] = await Promise.all([
      get(db, 'photos'), get(db, 'settings', 'active'), get(db, 'cubes'),
    ])
    for (const cube of tables) cubes.set(cube.id, cube)
    const thumbs = await Promise.all(records.map(photo => get(db, 'thumbs', photo.id)))
    records.forEach((photo, i) => {
      if (thumbs[i]) photo.thumb = URL.createObjectURL(restore(thumbs[i]))
    })
    photos = records.sort((a, b) => a.order - b.order)
    if (photos.some(p => p.id === selected)) activeId = selected
  } catch (error) {
    db?.close()
    db = null
    warn(error)
  }
  for (const photo of photos) {
    if (!photo.thumb && photo.demo) photo.thumb = asset(photo, '-small.jpg')
  }

  // A quota failure can abort an entire transaction after an individual put succeeds.
  async function write(stores, changes) {
    if (!db) return false
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, 'readwrite')
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
        try {
          changes(name => tx.objectStore(name))
        } catch (error) {
          tx.abort()
          reject(error)
        }
      })
      return true
    } catch (error) {
      warn(error)
      return false
    }
  }

  function select(id) {
    activeId = id
    return write(['settings'], store => store('settings').put(id, 'active'))
  }

  async function add(file) {
    const [{ width, height, blob }, exif] = await Promise.all([preview(file), readExif(file)])
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    const photo = {
      id, name: file.name, ...exif, width, height, demo: false, rating: 0, data: null,
      order: (photos.at(-1)?.order ?? -1) + 1, thumb: URL.createObjectURL(blob),
    }
    photos.push(photo)
    memory.set(id, file)
    if (!db) return photo
    const [imageData, smallData] = await Promise.all([binary(file), binary(blob)])
    const saved = await write(['photos', 'originals', 'thumbs'], store => {
      store('photos').add(metadata(photo))
      store('originals').add(imageData, id)
      store('thumbs').add(smallData, id)
    })
    if (saved) memory.delete(id)
    return photo
  }

  function save(photo) {
    if (!photos.includes(photo) || memory.has(photo.id)) return Promise.resolve(false)
    return write(['photos'], store => store('photos').put(metadata(photo)))
  }

  async function updateThumb(photo, blob) {
    if (!photos.includes(photo) || !blob) return Promise.resolve(false)
    release(photo)
    photo.thumb = URL.createObjectURL(blob)
    if (memory.has(photo.id)) return Promise.resolve(false)
    const record = await binary(blob)
    if (!photos.includes(photo)) return false
    return write(['thumbs'], store => store('thumbs').put(record, photo.id))
  }

  async function original(id) {
    const photo = photos.find(p => p.id === id)
    if (photo?.demo) {
      const response = await fetch(asset(photo, '.jpg'))
      if (response.ok) return response.blob()
    } else if (photo) {
      const file = memory.get(id) ?? await get(db, 'originals', id)
      if (file) return restore(file)
    }
    throw new Error('No se encontró el original de esta foto.')
  }

  function remove(id) {
    const index = photos.findIndex(p => p.id === id)
    if (index < 0) return Promise.resolve(false)
    release(photos.splice(index, 1)[0])
    memory.delete(id)
    const restoreSamples = photos.length === 0
    if (restoreSamples) {
      for (const p of samples()) photos.push({...p, thumb:asset(p, '-small.jpg')})
    }
    if (activeId === id) activeId = (photos[index] ?? photos.at(-1)).id
    return write(['photos', 'originals', 'thumbs', 'settings'], store => {
      store('photos').delete(id)
      if (restoreSamples) for (const p of photos) store('photos').add(metadata(p))
      store('originals').delete(id)
      store('thumbs').delete(id)
      store('settings').put(activeId, 'active')
    })
  }

  async function storeCube(name, cube) {
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    let title = name
    for (let i = 2; Array.from(cubes.values()).some(c => c.name === title); i++) {
      title = name + ' (' + i + ')'
    }
    const entry = { ...cube, name: title, id }
    const stored = await write(['cubes'], store => store('cubes').add(entry))
    if (db && !stored) throw Error('No se pudo guardar la LUT en el navegador.')
    cubes.set(id, entry)
    return id
  }

  function dispose() {
    photos.forEach(release)
    memory.clear()
    db?.close()
  }

  return { photos, get activeId() { return activeId }, select, add, save, storeCube, updateThumb, original, remove, dispose }
}
