// Only camera RAW files trigger a download of the local LibRaw Wasm decoder.
export const rawAccept = '.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.sr2,.srf,.raf,.orf,.rw2,.pef,.rwl,.srw,.3fr,.fff,.iiq,.mef,.mos,.mrw,.x3f,.raw'
const extensions = new Set(rawAccept.split(','))

export function isRaw(file) {
  const name = typeof file === 'string' ? file : file?.name || ''
  return extensions.has(name.slice(name.lastIndexOf('.')).toLowerCase()) ||
    /^image\/(x-luma-raw|x-adobe-dng|dng|x-canon-cr[23]|x-nikon-nef|x-sony-arw)$/i.test(file?.type)
}

export {uploadRaw} from './raw-upload.js'

export async function decodeRaw(blob, colorSpace='srgb') {
  if (blob.size > 512 * 1024 * 1024) throw Error('This RAW is too large to develop in this browser.')
  const worker = new Worker(new URL('./raw-worker.js', import.meta.url), {type:'module'})
  let timer
  try {
    const result = await new Promise((resolve, reject) => {
      worker.onerror = () => reject(Error('Could not start the local RAW decoder.'))
      worker.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data)
      timer = setTimeout(() => reject(Error('RAW decoding timed out.')), 180000)
      worker.postMessage({file:blob, colorSpace})
    })
    const {width,height,rgba,preview,info,scene,sceneProxy} = result
    const previewSpace = scene ? 'srgb' : colorSpace
    const image = document.createElement('canvas')
    image.width = result.previewWidth ?? width
    image.height = result.previewHeight ?? height
    const ctx = image.getContext('2d', {colorSpace:previewSpace})
    if (!ctx) throw Error('Insufficient memory to prepare the RAW preview.')
    const frame = new ImageData(preview, image.width, image.height, {colorSpace:previewSpace})
    if (colorSpace === 'display-p3' && frame.colorSpace !== colorSpace) {
      throw Error('This browser does not support Display P3 image data.')
    }
    ctx.putImageData(frame, 0, 0)
    return Object.assign(image, {naturalWidth:width, naturalHeight:height, raw16:rgba, rawInfo:info, colorSpace, scene, sceneProxy})
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}
