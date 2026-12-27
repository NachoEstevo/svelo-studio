// Each camera frame is immutable. Refinement replaces raw16, so the full
// demosaic receives its own estimate even when its dimensions stay the same.
const readings = new WeakMap()
export function noiseReading(engine,source) {
  const {raw16} = source
  let reading = readings.get(raw16)
  if (!reading) {
    reading = engine.rawNoise(source)
    readings.set(raw16,reading)
  }
  return reading
}

// This is a starting point in camera space. It is independent of exposure,
// profile and crop. Store the resulting amounts, never the measured pixels.
export function autoRawDetail(engine,source) {
  const {luma,chroma,confidence} = noiseReading(engine,source)
  const mono = source.scene.whiteBalanceSource==='monochrome'
  const estimate = (sigma,fallback) => sigma*confidence + fallback*(1-confidence)
  const strength = (sigma,scale) => Math.min(88,Math.round(16*Math.log2(1+sigma/scale)))
  const denoise = strength(estimate(luma,.0008),.00065)
  const colorNoise = mono ? 0 : strength(estimate(chroma,.0015),.0004)
  const xtrans = source.scene.xtrans
  return {
    rawDetail:true,denoise,colorNoise,noiseDetail:Math.round(65-denoise*.23),
    sharpen:Math.round((xtrans?44:38)-denoise*.24),
    radius:xtrans?1.2:1,masking:Math.round(24+denoise*.7),
  }
}
