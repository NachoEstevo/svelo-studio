import {sceneSettings, sceneParams, renderScene, finishScene} from './raw-scene.js'
import {readDngCamera} from './camera-profile.js'
import {isXTransRaf} from './raf.js'
import factory from '../assets/raw/wlibraw.js'
import {createBindings} from '../assets/raw/api.js'
import {WLibRawFile} from '../assets/raw/file.js'
import {OutputColor} from '../assets/raw/types.js'

// In LibRaw 0.22.2 output_color 7 selects P3 primaries with a D65 white.
// The wrapper's enum currently stops at ACES (6), but passes through 7.
// Keep this branch covered by a wide-gamut DNG and an independent matrix test.
const p3D65 = 7

// Ask LibRaw for linear values. Its default transfer is BT.709. Both sRGB and
// Display P3 expect the following piecewise sRGB transfer instead.
const encoded = Uint16Array.from({length:65536}, (_, i) => {
  const y = i / 65535
  const x = y <= .0031308 ? 12.92 * y : 1.055 * y ** (1/2.4) - .055
  return Math.round(65535 * x)
})

function describe(meta, version) {
  const make = meta.normalizedMake || meta.make || ''
  const model = meta.normalizedModel || meta.model || ''
  const seconds = meta.shutter
  return {
    model:model.toLowerCase().startsWith(make.toLowerCase()) ? model : (make + ' ' + model).trim(),
    lens:meta.focalLength ? Number(meta.focalLength.toFixed(1)) + ' mm' : '',
    iso:meta.isoSpeed ? 'ISO ' + Math.round(meta.isoSpeed) : '',
    aperture:meta.aperture ? 'f/' + Number(meta.aperture.toFixed(2)) : '',
    shutter:!seconds ? '' : seconds < .25 ? '1/' + Math.round(1/seconds) + ' s' : Number(seconds.toPrecision(4)) + ' s',
    black:meta.black, white:meta.maximum, rawVersion:version,
  }
}

function render(image, info) {
  const {width, height, colors, bits} = image
  if (bits !== 16 || ![1,3].includes(colors) || !width || !height) {
    throw Error('Unsupported RAW channel layout.')
  }
  if (colors === 3 && !image.icc) throw Error('This camera is missing a usable input color matrix.')
  const pixels = image.toUint16Array()
  if (pixels.length !== width * height * colors) throw Error('Incomplete RAW pixel buffer.')
  const rgba = new Uint16Array(width * height * 4)
  const preview = new Uint8ClampedArray(rgba.length)
  for (let i = 0, j = 0; i < pixels.length; i += colors, j += 4) {
    const red = encoded[pixels[i]]
    const green = colors === 1 ? red : encoded[pixels[i+1]]
    const blue = colors === 1 ? red : encoded[pixels[i+2]]
    rgba[j] = red
    rgba[j+1] = green
    rgba[j+2] = blue
    rgba[j+3] = 65535
    preview[j] = red / 257
    preview[j+1] = green / 257
    preview[j+2] = blue / 257
    preview[j+3] = 255
  }
  return {width, height, rgba, preview, info}
}

async function accelerated(input,meta,scene,info,{preview,sites,maxWorkers,owned}) {
  try {
    const {developXTrans}=await import('./xtrans.js')
    const frame=await developXTrans(input,meta,scene.whiteBalance,{preview,sites,maxWorkers,owned})
    if(!frame)return null
    const image=finishScene(frame,info,scene,encoded)
    if(frame.sites) {
      // Keep the sensor orientation and camera state private. The editor
      // can select a profile before it asks for the final demosaic.
      const {width,height,flip}=meta
      image.sites={...frame.sites,width,height,flip,...structuredClone({scene,info})}
    }
    return {...image,rawPreview:preview,rawAccelerated:true}
  } catch {
    // The stock decoder remains available when acceleration is unavailable.
    return null
  }
}

export function resumeXTrans(sites,maxWorkers) {
  return accelerated(null,sites,sites.scene,sites.info,{preview:false,sites,maxWorkers})
}

export async function developRaw(input, colorSpace='srgb', {preview=false,parallel=true,maxWorkers,owned=false}={}) {
  if (!['srgb','display-p3','scene'].includes(colorSpace)) throw Error('Unsupported RAW color space.')
  const outputColor = colorSpace === 'scene' ? OutputColor.Raw : colorSpace === 'display-p3' ? p3D65 : OutputColor.SRGB
  const module = await factory({noInitialRun:true})
  const api = createBindings(module)
  const file = WLibRawFile.open(module, api, input)
  try {
    const meta = file.metadata
    if (meta.rawWidth * meta.rawHeight > 120_000_000) {
      throw Error('This RAW exceeds the current 120 MP sensor limit.')
    }
    const info = describe(meta, api.version())
    const scene = colorSpace === 'scene' ? sceneSettings(meta) : null
    if (scene) {
      scene.model = info.model
      if(meta.isoSpeed>0)scene.iso=meta.isoSpeed
      if (meta.dngVersion) {
        const camera = readDngCamera(input,info.model)
        scene.xyzToCamera ??= camera.xyzToCamera ?? null
        if (camera.embeddedProfile) scene.embeddedProfile = camera.embeddedProfile
        if (camera.sensorCalibration) scene.sensorCalibration = camera.sensorCalibration
      }
    }
    // Only the interactive X-Trans pass uses bilinear interpolation. Keep
    // camera samples, white balance, orientation and native dimensions.
    const xtrans = !!scene && isXTransRaf(input)
    if (xtrans) scene.xtrans = true
    const rawPreview = preview && xtrans
    if (xtrans && parallel && scene.whiteBalanceSource==='camera' && !meta.dngVersion &&
        meta.rawCount===1 && typeof WorkerGlobalScope!=='undefined') {
      // Keep the original file open until we have a complete frame. A
      // browser can restrict nested workers, SIMD or module loading.
      const frame=await accelerated(input,meta,scene,info,{preview,maxWorkers,owned})
      if(frame)return frame
    }
    const image = file.decode({
      outputBps:16, outputColor, linear:true, noAutoBright:true,
      userQual:rawPreview ? 0 : 3, ...(scene ? sceneParams(scene) : {useCameraWb:true, highlightMode:2}),
    })
    try {
      if (scene) return {...renderScene(image, info, scene, encoded), rawPreview}
      if (outputColor === p3D65 && image.colors === 3 &&
          (!image.icc || !new TextDecoder().decode(image.icc).includes('DCI-P3 D65 gamma 1 toe slope 1'))) {
        throw Error('The RAW decoder did not return linear P3 data.')
      }
      return render(image, info)
    } finally { image.free() }
  } finally { file.close() }
}
