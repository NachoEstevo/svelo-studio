import {developRaw} from './raw-decode.js'

self.onmessage = async ({data:{file,colorSpace,preview,parallel,sites}}) => {
  try {
    const image = await developRaw(await file.arrayBuffer(), colorSpace, {preview,parallel,sites})
    const transfer = [image.rgba.buffer, image.preview.buffer]
    if (image.sites) transfer.push(image.sites.samples.buffer)
    const proxy = image.sceneProxy?.raw16
    if (proxy && proxy !== image.rgba) transfer.push(proxy.buffer)
    self.postMessage(image, transfer)
  } catch (error) {
    const message = error?.name === 'WLibRawError'
      ? 'Unsupported camera or damaged RAW file.'
      : error?.message || 'RAW development failed.'
    self.postMessage({error:message})
  }
}
