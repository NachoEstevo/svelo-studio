// Each camera frame is immutable. Refinement replaces raw16, so the full
// demosaic receives its own estimate even when its dimensions stay the same.
const readings = new WeakMap()
const broadReadings = new WeakMap()
export function noiseReading(engine,source,coarse=false) {
  const {raw16} = source
  const cache = coarse ? broadReadings : readings
  let reading = cache.get(raw16)
  if (!reading) {
    reading = coarse ? engine.rawNoiseScales(source) : engine.rawNoise(source)
    cache.set(raw16,reading)
  }
  return reading
}

// This is a starting point in camera space. It is independent of exposure,
// profile and crop. Store the resulting amounts, never the measured pixels.
export function autoRawDetail(engine,source) {
  const {luma,chroma,confidence} = noiseReading(engine,source)
  const coarse = noiseReading(engine,source,true)
  const mono = source.scene.whiteBalanceSource==='monochrome'
  // A broad color patch can fill a whole fine tile. Keep enough reduction
  // to address it even if the fine reading is zero in that channel.
  const estimate = (fine,broad,fallback) => Math.max(fine*confidence+fallback*(1-confidence),
    .5*broad*coarse.confidence)
  // Dark high-ISO exposures can have low absolute RMS and few unclipped
  // coarse patches. Limit the ISO prior to frames with measurable noise.
  const iso = source.scene.iso||0
  const evidence = confidence*Math.min(1,Math.max(luma,mono?0:chroma)/.0005)
  const high = Math.min(1,Math.max(0,Math.log2(iso/800)/3))*evidence
  const broad = Math.max(coarse.luma,mono?0:coarse.chroma)*coarse.confidence
  const noiseScale = Math.round(Math.max(70*high,Math.min(85,Math.max(0,(broad-.00125)*16000))))
  const strength = (sigma,scale,boost) => Math.min(88,Math.round(16*Math.log2(1+sigma/scale)+boost*high))
  const denoise = strength(estimate(luma,coarse.luma,.0008),.00065,26)
  const colorNoise = mono ? 0 : strength(estimate(chroma,coarse.chroma,.0015),.0004,36)
  const xtrans = source.scene.xtrans
  const protectSkin = !mono&&noiseScale>0&&denoise>0
  return {
    rawDetail:true,denoise,colorNoise,noiseScale,protectSkin,skinRefine:protectSkin,
    signalDetail:!mono&&high>0&&noiseScale>0&&denoise>0,
    noiseDetail:Math.round(65-denoise*.23),
    sharpen:Math.round((xtrans?44:38)-denoise*.24),
    radius:xtrans?1.2:1,masking:Math.round(24+denoise*.7),
  }
}
