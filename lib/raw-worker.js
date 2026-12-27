import {developRaw} from './raw-decode.js'

self.onmessage = async ({data:file}) => {
  try {
    const image = await developRaw(await file.arrayBuffer())
    self.postMessage(image, [image.rgba.buffer, image.preview.buffer])
  } catch (error) {
    const message = error?.name === 'WLibRawError'
      ? 'Unsupported camera or damaged RAW file.'
      : error?.message || 'RAW development failed.'
    self.postMessage({error:message})
  }
}
