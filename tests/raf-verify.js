import {decodeRaw} from '../lib/raw.js'

function equal(a,b,label) {
  if (a.length!==b.length) throw Error(label+' length mismatch.')
  for (let i=0; i<a.length; i++) {
    if (a[i]!==b[i]) throw Error(label+' sample '+i+' differs ('+a[i]+' vs '+b[i]+').')
  }
}

function compare(a,b) {
  if (a.rawPreview!==b.rawPreview || a.naturalWidth!==b.naturalWidth || a.naturalHeight!==b.naturalHeight ||
      a.sceneProxy.width!==b.sceneProxy.width || a.sceneProxy.height!==b.sceneProxy.height ||
      JSON.stringify(a.scene)!==JSON.stringify(b.scene) || JSON.stringify(a.rawInfo)!==JSON.stringify(b.rawInfo)) {
    throw Error('Development metadata mismatch.')
  }
  equal(a.raw16,b.raw16,'Native RGBA16')
  equal(a.sceneProxy.raw16,b.sceneProxy.raw16,'Fit RGBA16')
  const pixels = image => image.getContext('2d').getImageData(0,0,image.width,image.height).data
  equal(pixels(a),pixels(b),'Library thumbnail')
}

// Keep only the preceding frame for comparison. The stock worker is
// independent of both the optional accelerator and its packed sensor plane.
export async function verifyRaf(file,log,maxWorkers) {
  const times = {}
  async function measure(label,run) {
    const start = performance.now()
    const image = await run()
    if (image.rawThreads>maxWorkers) throw Error('Worker limit exceeded.')
    const ms = performance.now()-start
    times[label] = ms
    log(label+' · '+ms.toFixed(1)+' ms · '+image.rawThreads+' worker'+(image.rawThreads===1?'':'s'))
    return image
  }

  let preview = await measure('Interactive',()=>decodeRaw(file,'scene',{preview:true,maxWorkers}))
  if (!preview.rawPreview || !preview.refineRaw) throw Error('This RAF or browser does not support accelerated X-Trans.')
  log(preview.scene.model+' · '+preview.naturalWidth+' × '+preview.naturalHeight)
  compare(preview,await measure('Reference preview',()=>decodeRaw(file,'scene',{preview:true,parallel:false})))
  let refined = await measure('Refinement',()=>preview.refineRaw())
  preview = null
  if (refined.rawPreview || !refined.rawAccelerated) throw Error('Refinement used a fallback.')
  const direct = await measure('Direct full',()=>decodeRaw(file,'scene',{maxWorkers}))
  if (!direct.rawAccelerated) throw Error('Direct development used a fallback.')
  compare(refined,direct)
  refined = null
  compare(direct,await measure('Reference full',()=>decodeRaw(file,'scene',{parallel:false})))
  log('Identical native RGBA16, Fit RGBA16, thumbnails and metadata.')
  return times
}
