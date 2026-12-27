import {resampleRaw} from './raw-upload.js'

const identity = [1,0,0,0,1,0,0,0,1]

// LibRaw's rgb_cam already maps white-balanced camera RGB to linear sRGB.
// Keep it separate from the unsigned samples so the transform can produce
// negative and above-white values all the way to the display transform.
function matrixFor(meta) {
  if (meta.colors === 1) return identity.slice()
  const matrix = meta.rgbCam?.flatMap(row => row.slice(0,3))
  if (meta.colors !== 3 || matrix?.length !== 9 || !matrix.every(Number.isFinite)) {
    throw Error('Unsupported camera color layout for scene-linear processing.')
  }
  const [a,b,c,d,e,f,g,h,i] = matrix
  if (Math.abs(a*(e*i-f*h) - b*(d*i-f*g) + c*(d*h-e*g)) < 1e-7) {
    throw Error('A camera color matrix is required for scene-linear processing.')
  }
  return matrix
}

export function sceneSettings(meta) {
  const cameraMatrix = matrixFor(meta)
  const mono = meta.colors === 1
  const gains = meta.cameraMultipliers?.slice(0,3)
  const camera = !mono && gains?.length === 3 && gains.every(g => Number.isFinite(g) && g > 0)
    && Math.max(...gains) / Math.min(...gains) <= 32
  const whiteBalance = camera ? gains.map(g => g/Math.min(...gains)) : [1,1,1]
  const basis = meta.camXyz?.slice(0,3).flatMap(row => row.slice(0,3))
  const xyzToCamera = camera && basis?.length===9 && basis.every(Number.isFinite) && basis.some(Boolean) ? basis : null
  const headroom = Math.max(...whiteBalance)
  const clipLevels = camera || mono ? whiteBalance.map(g => g/headroom) : null
  return {
    xyzToCamera, cameraMatrix, matrix:cameraMatrix.map(v => v*headroom), whiteBalance, headroom, clipLevels,
    whiteBalanceSource:mono ? 'monochrome' : camera ? 'camera' : 'automatic',
  }
}

export function sceneParams(scene) {
  const [r,g,b] = scene.whiteBalance
  // highlight=1 divides every channel by the largest gain before demosaicing.
  // A higher mode would replace or blend highlights before exposure controls.
  return {highlightMode:1, userWb:[r,g,b,g], useAutoWb:scene.whiteBalanceSource === 'automatic'}
}

export function sceneProxy(source, maxEdge = 2560) {
  const scale = Math.min(1,maxEdge/Math.max(source.width,source.height))
  const width = Math.max(1,Math.round(source.width*scale))
  const height = Math.max(1,Math.round(source.height*scale))
  let raw16 = source.raw16
  if (scale < 1) {
    raw16 = new Uint16Array(width*height*4)
    resampleRaw(source,width,height,0,0,width,height,raw16)
  }
  return {width,height,raw16,scene:source.scene,colorSpace:'scene'}
}

// This small, display-ready buffer is only for the library and Canvas2D.
// The GPU preview and exports always sample the independent 16-bit data.
function thumbnail(proxy, encoded) {
  const {raw16,scene:{matrix:m}} = proxy
  const result = new Uint8ClampedArray(raw16.length)
  const byte = x => encoded[Math.max(0,Math.min(65535,Math.round(x)))] / 257
  for (let j=0; j<raw16.length; j+=4) {
    const r=raw16[j], g=raw16[j+1], b=raw16[j+2]
    result[j]   = byte(m[0]*r + m[1]*g + m[2]*b)
    result[j+1] = byte(m[3]*r + m[4]*g + m[5]*b)
    result[j+2] = byte(m[6]*r + m[7]*g + m[8]*b)
    result[j+3] = 255
  }
  return result
}

export function renderScene(image, info, scene, encoded) {
  const {width,height,colors,bits} = image
  if (bits!==16 || ![1,3].includes(colors) || !width || !height || image.icc) {
    throw Error('The RAW decoder did not return linear camera samples.')
  }
  const pixels = image.toUint16Array()
  if (pixels.length !== width*height*colors) throw Error('Incomplete RAW pixel buffer.')
  const rgba = new Uint16Array(width*height*4)
  const gray = colors===1
  for (let i=0,j=0; i<pixels.length; i+=colors,j+=4) {
    rgba[j]   = pixels[i]
    rgba[j+1] = gray ? pixels[i] : pixels[i+1]
    rgba[j+2] = gray ? pixels[i] : pixels[i+2]
    rgba[j+3] = 65535
  }
  return finishScene({width,height,rgba},info,scene,encoded)
}

export function finishScene({width,height,rgba,rawThreads=1},info,scene,encoded) {
  const proxy = sceneProxy({width,height,raw16:rgba,scene})
  const small = sceneProxy(proxy,1024)
  return {
    width,height,rgba,scene,sceneProxy:proxy,info,rawThreads,
    preview:thumbnail(small,encoded),previewWidth:small.width,previewHeight:small.height,
  }
}
