import {newMask} from '../lib/geo.js'
import {newPoint} from '../lib/points.js'
import {newSky} from '../lib/sky.js'

export function shootSettings(renderer) {
  const settings={exposure:.75}
  if(renderer===3) settings.cameraProfile='embedded'
  if(renderer===4) Object.assign(settings,{cameraProfile:'embedded',hueSatMap:true})
  if(renderer===5) settings.rawDetail=true
  if(renderer===6) Object.assign(settings,{noiseScale:80,protectSkin:true})
  if(renderer===7) settings.skinRefine=true
  if(renderer===8) settings.points=[{...newPoint([215,167,116],true),recoverTexture:true}]
  if(renderer===9) Object.assign(settings,{cameraProfile:'embedded',profileExposure:true,profileTone:true,profileLook:true})
  if([11,18,20,22].includes(renderer)) settings.heals=[{enabled:true,x:.3,y:.1,sx:.4,sy:.2,radius:2,
    feather:35,opacity:100,match:90,mode:'auto',path:[[.1,.1],[.5,.25]]}]
  if([18,20,22].includes(renderer))settings.heals[0].wireDetail=true
  if(renderer===20)settings.heals[0].wireSignal=[.8,.02,.05]
  if(renderer===22)settings.heals[0].wireSignal=[.9,.14,.8,1.05]
  if(renderer===15) Object.assign(settings,{rawDetail:true,signalDetail:true})
  if(renderer===21) Object.assign(settings,{rawDetail:true,denoise:60,aiDenoise:true})
  if(renderer===12||renderer===16||renderer===17||renderer===19) {
    const crop={x:0,y:0,w:1,h:1}
    const brush=newMask('brush',crop)
    if(renderer<19)delete brush.anchor
    brush.strokes=[{mode:'add',size:32,flow:60,feather:72,points:[[.5,.5,1],[.6,.5,.9]]}]
    if(renderer===17)brush.strokes[0].size=.2
    settings.sky=newSky(0,'rose')
    settings.masks=[brush]
    if(renderer===16) {
      settings.masks.push(newMask('radial',crop))
      Object.assign(brush,{density:65,highlights:11,tint:-14,links:[{index:1,op:'subtract'}]})
    } else {
      for(const key of ['density','highlights','tint']) delete brush[key]
    }
  }
  return settings
}

// Construct historical files without asking the current writer to imitate a
// past renderer. Tests use both sparse legacy settings and full current edits.
export async function historicalSidecar(file,renderer,process,settings={exposure:.75},dimensions=[300,200]) {
  const utf8=new TextEncoder()
  const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hash=Array.from(await digest(await file.arrayBuffer()),v=>v.toString(16).padStart(2,'0')).join('')
  const [width,height]=dimensions
  const bytes=utf8.encode(JSON.stringify({
    renderer,sidecar:true,rating:3,tables:[],
    source:{name:file.name,size:file.size,type:file.type,width,height,hash},
    data:{process,cursor:0,history:[{label:'Original',settings}]},
  }))
  const header=new Uint8Array(44)
  header.set(utf8.encode('LUMA0001'))
  new DataView(header.buffer).setUint32(8,bytes.length,true)
  header.set(await digest(bytes),12)
  return new Blob([header,bytes])
}
