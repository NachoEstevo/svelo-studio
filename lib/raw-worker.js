import {developRaw,resumeXTrans} from './raw-decode.js'

self.onmessage = async ({data:{file,colorSpace,preview,parallel,sites,maxWorkers}}) => {
  try {
    // The preview carries an independent copy of its camera state. Only
    // read the file a second time if the accelerated refinement fails.
    const resumed=sites && !preview && colorSpace==='scene' && parallel?
      await resumeXTrans(sites,maxWorkers):null
    const image=resumed??await developRaw(await file.arrayBuffer(),colorSpace,
      {preview,parallel:parallel&&!sites,maxWorkers,owned:true})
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
