import {snapshot,sameEdit} from './edit-media.js'
import {maxPoints} from './points.js'
export const geometryKeys = ['rotation','flipX','flipY','crop','straighten','masks','sky','optics','heals']
export const light = ['exposure','contrast','highlights','shadows','whites','blacks']
export const color = ['temperature','tint','vibrance','saturation']
export const detail = ['sharpen','radius','masking','denoise']
export const effects = ['texture','clarity','dehaze','vignette','grain']
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo,x))
export const full = () => ({x:0,y:0,w:1,h:1})

// An absent skinRefine must keep the original protection in saved edits.
export const rawDetailDefaults={
  rawDetail:true,colorNoise:0,noiseDetail:50,noiseScale:0,protectSkin:false,skinRefine:false,signalDetail:false,aiDenoise:false,
}
export const rawDefaults={rolloff:50,recovery:75,reconstruction:0}

// Local library records predate renderer tags. Upgrade only scene-linear
// histories that lacked the recovery switch, including unvisited redo steps.
export function preserveRecovery(data) {
  if(data?.process==='scene')for(const {settings} of data.history)settings.recoveryLegacy??=true
}

export function defaults() {
  return {
    ...Object.fromEntries([...light,...color,...detail,...effects].map(key=>[key,0])),
    optics:{distortion:0,vertical:0,horizontal:0,redCA:0,blueCA:0},heals:[],
    points:[],mono:{enabled:false,red:21,green:72,blue:7},grainSize:1,roughness:50,
    ...rawDetailDefaults,rawDetail:false,
    ...rawDefaults,recoveryLegacy:false,cameraProfile:'',hueSatMap:false,profileLook:false,profileTone:false,profileExposure:false,
    kelvin:0,wbTint:0,radius:1,calibration:[[0,0],[0,0],[0,0]],
    lutId:'',lutAmount:100,rotation:0, flipX:false, flipY:false, straighten:0, crop:full(), masks:[],sky:null,
    curves:Array.from({length:4},()=>[[0,0],[1,1]]),
    hsl:Array.from({length:8},()=>[0,0,0]),
    grading:[[0,0,0],[0,0,0],[0,0,0]], balance:0,
  }
}

export function styleFrom(settings) {
  const local = {...settings}
  for(const key of geometryKeys) delete local[key]
  const style = structuredClone(local)
  delete style.cameraProfile
  delete style.hueSatMap
  delete style.profileLook
  delete style.profileTone
  delete style.profileExposure
  delete style.rawDetail
  delete style.recoveryLegacy
  if(style.points) style.points=style.points.filter(p=>p.mask<0)
  return style
}

// Global styles never transfer mask indices to a different photograph.
function mergedPoints(settings,style) {
  return [...(style.points||[]).filter(p=>p.mask<0),...(settings.points||[]).filter(p=>p.mask>=0)]
}

export function checkStyle(settings,style) {
  if(mergedPoints(settings,style).length>maxPoints)
    throw Error('Too many Point Color samples. Keep at most '+maxPoints+' across incoming colors and existing local adjustments.')
}

export function applyStyle(settings,style) {
  checkStyle(settings,style)
  const global=structuredClone(style)
  for(const key of geometryKeys) delete global[key]
  delete global.cameraProfile
  delete global.hueSatMap
  delete global.profileLook
  delete global.profileTone
  delete global.profileExposure
  // Preserve the receiving photo's detail process when syncing a look.
  delete global.rawDetail
  delete global.recoveryLegacy
  global.points=mergedPoints(settings,global)
  return Object.assign(settings,global)
}

export function newEdits(id) {
  const data={cursor:0,history:[{label:'Original',settings:defaults()}]}
  if(id==='demo-1'){
    record(data,{
      ...defaults(),exposure:.20,contrast:19,highlights:-23,shadows:17,whites:9,blacks:-12,
      temperature:6,tint:-5,vibrance:18,saturation:4,
    },'Andean light')
  }
  return data
}

export function record(data, settings, label, group) {
  const current = data.history[data.cursor].settings
  if(sameEdit(settings,current)) return false
  const step={label,settings:snapshot(settings,current)}
  // A revision key binds thumbnails to a branch without repeating image bytes.
  if(settings.sky||settings.masks?.some(m=>m.bitmap||m.strokes?.length))step.previewKey=crypto.randomUUID()
  // Consecutive changes from one wheel gesture share an undo step. Keep
  // the group outside saved data and never merge across an undo or edit.
  const replace=data.cursor>0&&data.cursor===data.history.length-1&&group?.last===data.history[data.cursor]
  data.history.splice(replace?data.cursor:data.cursor+1, Infinity, step)
  if(group)group.last=step
  if(data.history.length>81) data.history.splice(1,1)
  data.cursor = data.history.length-1
  return true
}

// Estimate the 1st, 50th and 99th percentiles of the three original channels.
// Protect intentional low-key photos by limiting the EV correction.
export function autoTone(bins) {
  const total = bins.reduce((a,b)=>a+b,0)
  function quantile(q) {
    let n=0
    for(let i=0;i<256;i++){
      n+=bins[i]+bins[i+256]+bins[i+512]
      if(n>=total*q) return i
    }
    return 255
  }
  const low=quantile(.01),mid=quantile(.5),high=quantile(.99)
  return {
    exposure:clamp(Math.round(Math.log2(116/Math.max(1,mid))*100)/100,-1.25,1.25),
    contrast:clamp(Math.round((225-high+low)*.32),-8,30),
    highlights:clamp(Math.round((214-high)*.72),-35,8),
    shadows:clamp(Math.round((35-low)*.65),-12,25),
    whites:clamp(Math.round((242-high)*.55),-8,30),
    blacks:clamp(Math.round((8-low)*.8),-32,5)
  }
}
