import {deltaE00} from './colorimetry.js'
import {dimensions} from '../render/geometry.js'

// Both triplets are entered by the photographer. A display RGB sample is
// never used as a substitute for a measurement with a known reference white.
function triplet(values) {
  if (!Array.isArray(values)||values.length!==3) throw Error('Enter L*, a* and b* together.')
  const present=values.map(v=>v!=null&&String(v).trim()!=='')
  if (!present.some(Boolean)) return null
  if (!present.every(Boolean)) throw Error('Enter L*, a* and b* together.')
  const lab=values.map(Number)
  if (!lab.every(Number.isFinite)) throw Error('Check the Lab coordinates.')
  if (lab[0]<0||lab[0]>100) throw Error('L* must be between 0 and 100.')
  return lab
}

export function checkPatch({name,target,measured}) {
  const ref=triplet(target),sample=triplet(measured)
  const delta=ref&&sample?deltaE00(ref,sample):null
  if (delta!==null&&!Number.isFinite(delta)) throw Error('Check the Lab coordinates.')
  return {name:name.trim(),target:ref,measured:sample,delta}
}

export function proofDetails(photo,settings,{file,space,hash,options,monitorHash}) {
  const {width,height}=dimensions(photo.width,photo.height,settings)
  const {data}=photo
  const input=options.inputSpace==='display-p3'?'Display P3':'sRGB'
  return [
    ['Photo',photo.name],
    ['Revision',`${data.cursor+1} · ${data.history[data.cursor].label}`],
    ['Crop',`${width} × ${height} px`],
    ['Proof input',input],
    ['Output profile',file.name],
    ['Printer space',space],
    ['Intent',options.intent===1?'Relative colorimetric':'Perceptual'],
    ['Black point compensation',options.bpc?'On':'Off'],
    ['Simulate paper white',options.paper?'On':'Off'],
    ['Monitor gamut check',options.display?.name],
    ['Printer ICC SHA-256',hash],
    ['Monitor ICC SHA-256',monitorHash],
  ].filter(([,value])=>value)
}
